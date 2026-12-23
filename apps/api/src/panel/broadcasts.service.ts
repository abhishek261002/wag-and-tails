import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { toAppPhone } from '../wp/wp-link.js';
import { PanelService, type PanelCaller } from './panel.service.js';

// App broadcasts: one message to everybody in the customer app, or everybody in the partner app, written on the
// website panel. Each person gets it in the app's Notifications list, and as a pop-up on phones that allow it.
// Separate from the website's WhatsApp broadcast. Owner only.

const TITLE_MAX = 60;
const BODY_MAX = 240;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Longer than any send takes: a row still "sending" after this was cut off by a server restart. */
const STUCK_MS = 30 * 60_000;

interface Target { audience: 'customers' | 'partners'; city: string | null; mode: 'grooming' | 'walking' | null; important: boolean }

@Injectable()
export class BroadcastsService {
  private readonly logger = new Logger(BroadcastsService.name);

  constructor(private prisma: PrismaService, private notifications: NotificationsService, private panel: PanelService) {}

  private target(src: Record<string, unknown>): Target {
    const audience = src['audience'];
    if (audience !== 'customers' && audience !== 'partners') throw new BadRequestException('Choose customers or partners');
    const city = typeof src['city'] === 'string' ? src['city'].trim().slice(0, 80) || null : null;
    const m = src['mode'] || null;
    const mode = m === 'grooming' || m === 'walking' ? m : null;
    if (m !== null && mode === null) throw new BadRequestException('Unknown partner type');
    const important = src['important'] === true || src['important'] === '1';
    return { audience, city, mode: audience === 'partners' ? mode : null, important };
  }

  private where(t: Target): Prisma.UserWhereInput {
    const city = t.city ? { equals: t.city, mode: 'insensitive' as const } : null;
    if (t.audience === 'partners') {
      return {
        role: 'partner',
        isActive: true,
        partnerProfile: { is: { status: 'approved', ...(city ? { city } : {}), ...(t.mode ? { modes: { has: t.mode } } : {}) } },
      };
    }
    const and: Prisma.UserWhereInput[] = [];
    if (city) and.push({ OR: [{ customerProfile: { is: { city } } }, { addresses: { some: { isActive: true, city } } }] });
    // Offers and news respect the customer's "tips and offers" switch; service notices reach everyone.
    if (!t.important) and.push({ OR: [{ notificationPreference: { is: null } }, { notificationPreference: { is: { tips: true } } }] });
    return { role: 'customer', isActive: true, AND: and };
  }

  private message(b: Record<string, unknown>) {
    const title = String(b['title'] ?? '').replace(/\s+/g, ' ').trim();
    const body = String(b['body'] ?? '').trim();
    if (!title || !body) throw new BadRequestException('Write a title and a message');
    if (title.length > TITLE_MAX) throw new BadRequestException(`Keep the title within ${TITLE_MAX} letters`);
    if (body.length > BODY_MAX) throw new BadRequestException(`Keep the message within ${BODY_MAX} letters`);
    return { title, body };
  }

  private ownerOnly(c: PanelCaller) {
    if (c.role !== 'admin') throw new ForbiddenException('Only the owner can send app broadcasts.');
  }

  /** How many people and phones a broadcast would reach, and the last ones sent. */
  async overview(q: Record<string, unknown>) {
    const where = this.where(this.target(q));
    const [people, devices, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.pushToken.count({ where: { user: { is: where } } }),
      this.prisma.appBroadcast.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    return {
      people,
      devices,
      pushOn: this.notifications.pushOn(),
      history: rows.map((r) => ({
        ...r,
        status: r.status === 'sending' && Date.now() - r.createdAt.getTime() > STUCK_MS ? 'stopped' : r.status,
      })),
    };
  }

  async test(c: PanelCaller, b: Record<string, unknown>) {
    this.ownerOnly(c);
    const msg = this.message(b);
    const { audience } = this.target(b);
    const phone = toAppPhone(String(b['phone'] ?? ''));
    const user = phone ? await this.prisma.user.findFirst({ where: { phone, isActive: true, role: audience === 'partners' ? 'partner' : 'customer' }, select: { id: true } }) : null;
    if (!user) throw new BadRequestException(`No ${audience === 'partners' ? 'partner' : 'customer'} app account uses this number`);
    const devices = await this.prisma.pushToken.count({ where: { userId: user.id } });
    await this.notifications.sendPush(user.id, { ...msg, data: { type: 'broadcast' } }, { type: 'broadcast' });
    return { ok: true, devices };
  }

  /**
   * Starts a broadcast and answers at once; the pushes go out in the background. `id` comes from the page, one per
   * message, so a double click or a retry after a timeout never sends the same message twice.
   */
  async send(c: PanelCaller, b: Record<string, unknown>) {
    this.ownerOnly(c);
    const id = String(b['id'] ?? '').toLowerCase();
    if (!UUID.test(id)) throw new BadRequestException('Reload the page and try again');
    const t = this.target(b);
    const msg = this.message(b);

    const already = await this.prisma.appBroadcast.findUnique({ where: { id } });
    if (already) return { id, recipients: already.recipients, repeated: true };

    const users = await this.prisma.user.findMany({ where: this.where(t), select: { id: true } });
    if (users.length === 0) throw new BadRequestException('Nobody matches these choices');
    const userIds = users.map((u) => u.id);
    const devices = await this.prisma.pushToken.count({ where: { userId: { in: userIds } } });

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.appBroadcast.create({
          data: { id, audience: t.audience, city: t.city, partnerMode: t.mode, important: t.important, ...msg, recipients: userIds.length, devices, sentBy: c.by },
        });
        for (let i = 0; i < userIds.length; i += 1000) {
          await tx.notification.createMany({
            data: userIds.slice(i, i + 1000).map((userId) => ({ userId, type: 'broadcast', ...msg, data: { type: 'broadcast', broadcastId: id } })),
          });
        }
      }, { timeout: 60_000 });
    } catch (err) {
      // Two identical requests at the same moment: the other one is sending it.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { id, recipients: userIds.length, repeated: true };
      throw err;
    }

    await this.panel.log(c, 'app_broadcast.sent', 'app_broadcast', id, { audience: t.audience, city: t.city, mode: t.mode, title: msg.title, recipients: userIds.length });
    void this.push(id, userIds, msg);
    return { id, recipients: userIds.length, repeated: false };
  }

  private async push(id: string, userIds: string[], msg: { title: string; body: string }) {
    let pushed = 0;
    let status = 'sent';
    try {
      for (let i = 0; i < userIds.length; i += 1000) {
        pushed += await this.notifications.pushToUsers(userIds.slice(i, i + 1000), { ...msg, data: { type: 'broadcast', broadcastId: id } });
      }
    } catch (err) {
      status = 'stopped';
      this.logger.warn(`app broadcast ${id} stopped: ${(err as Error).message}`);
    }
    await this.prisma.appBroadcast.update({ where: { id }, data: { status, pushed, finishedAt: new Date() } }).catch((err) => this.logger.warn(`app broadcast ${id}: ${(err as Error).message}`));
  }
}
