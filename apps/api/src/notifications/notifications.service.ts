import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface SendOptions {
  /** Stored on the in-app notification, e.g. 'reminder.vaccination'. Defaults to 'system'. */
  type?: string;
  /** Optional categories the user can switch off; transactional messages leave this unset. */
  optional?: 'reminders' | 'tips';
  /** 'job' rings the partner app's job ringtone (a dog bark) on its own Android channel. */
  sound?: 'job';
}

// Must match the partner app: the Android channel it creates in push.ts and the file bundled via app.json.
export const JOB_CHANNEL_ID = 'job-requests';
export const JOB_SOUND = 'woof.wav';

export interface WalkRequestPayload {
  bookingId: string;
  petName: string;
  petBreed: string;
  durationMinutes: number;
  customerName: string;
  customerRating: number;
  pickupAddress: string;
  distanceKm: number;
  partnerPayout: number;
  expiresAt: string;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]+\]$/;
const BATCH = 100;

type DeviceToken = { id: string; token: string };

async function timedFetch(url: string, init: Record<string, unknown>): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal } as never);
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private prisma: PrismaService) {}

  // ── Sending ──────────────────────────────────────────────────────────────────

  /**
   * Saves an in-app notification and pushes it to the user's devices. Delivery problems are logged and
   * never thrown: a failed push must not fail the booking, payment or job that triggered it.
   * Returns null when the user switched this optional category off.
   */
  async sendPush(userId: string, payload: PushPayload, opts: SendOptions = {}) {
    if (opts.optional) {
      const pref = await this.prisma.notificationPreference.findUnique({ where: { userId } });
      if (pref && pref[opts.optional] === false) return null;
    }

    // The apps decide which screen a tap opens from this type. Most callers put it in data.type, so it must survive:
    // replacing it with 'system' made every tapped notification land on the inbox instead of the booking or job.
    const dataType = typeof payload.data?.['type'] === 'string' ? (payload.data['type'] as string) : undefined;
    const notification = await this.prisma.notification.create({
      data: { userId, type: opts.type ?? dataType ?? 'system', title: payload.title, body: payload.body, data: payload.data ?? {} },
    });

    try {
      await this.deliver(userId, { ...payload, data: { ...(payload.data ?? {}), notificationId: notification.id, type: dataType ?? opts.type ?? 'system' } }, opts.sound);
    } catch (err) {
      this.logger.warn(`push delivery to ${userId} failed: ${(err as Error).message}`);
    }
    return notification;
  }

  /** False while PUSH_PROVIDER is not set to expo: messages then only show inside the app. */
  pushOn() {
    return (process.env['PUSH_PROVIDER'] ?? 'mock').toLowerCase() === 'expo';
  }

  /** Pushes one message to every device of many people (a broadcast). Returns how many devices the push service accepted. */
  async pushToUsers(userIds: string[], payload: PushPayload): Promise<number> {
    const tokens = await this.prisma.pushToken.findMany({ where: { userId: { in: userIds } } });
    return this.pushTokens(tokens, payload, `${userIds.length} people`);
  }

  private async deliver(userId: string, payload: PushPayload, sound?: 'job') {
    const tokens = await this.prisma.pushToken.findMany({ where: { userId } });
    await this.pushTokens(tokens, payload, userId, sound);
  }

  private async pushTokens(tokens: DeviceToken[], payload: PushPayload, who: string, sound?: 'job'): Promise<number> {
    if (tokens.length === 0) return 0;

    if (!this.pushOn()) {
      this.logger.log(`[MOCK PUSH${sound ? ' 🔔 woof' : ''}] → ${who}: ${payload.title} — ${payload.body}`);
      return 0;
    }

    const valid = tokens.filter((t) => EXPO_TOKEN_RE.test(t.token));
    const stale = tokens.filter((t) => !EXPO_TOKEN_RE.test(t.token)).map((t) => t.id);
    if (stale.length) await this.prisma.pushToken.deleteMany({ where: { id: { in: stale } } });

    let accepted = 0;
    for (let i = 0; i < valid.length; i += BATCH) {
      try {
        accepted += await this.pushChunk(valid.slice(i, i + BATCH), payload, sound);
      } catch (err) {
        // One lost batch must not stop the rest.
        this.logger.warn(`push batch for ${who} failed: ${(err as Error).message}`);
      }
    }
    return accepted;
  }

  private async pushChunk(chunk: DeviceToken[], payload: PushPayload, sound?: 'job', split = true): Promise<number> {
    const messages = chunk.map((t) => ({
      to: t.token,
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
      sound: sound === 'job' ? JOB_SOUND : 'default',
      channelId: sound === 'job' ? JOB_CHANNEL_ID : 'default',
      priority: 'high',
      ttl: 60 * 60 * 24,
    }));
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (process.env['EXPO_ACCESS_TOKEN']) headers['Authorization'] = `Bearer ${process.env['EXPO_ACCESS_TOKEN']}`;

    const res = await timedFetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
    const json = (await res.json().catch(() => ({}))) as {
      data?: { status: string; message?: string; details?: { error?: string } }[];
      errors?: { code?: string; details?: Record<string, string[]> }[];
    };
    if (!res.ok) {
      // Expo refuses a whole batch that mixes devices of the customer app and the partner app, and says which is which.
      const mixed = json.errors?.find((e) => e.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS')?.details;
      if (split && mixed) {
        let accepted = 0;
        for (const list of Object.values(mixed)) {
          const group = chunk.filter((t) => list.includes(t.token));
          if (group.length) accepted += await this.pushChunk(group, payload, sound, false);
        }
        return accepted;
      }
      this.logger.warn(`Expo push responded ${res.status}`);
      return 0;
    }
    let accepted = 0;
    const dead: string[] = [];
    json.data?.forEach((ticket, idx) => {
      if (ticket.status === 'ok') accepted += 1;
      if (ticket.status === 'error') {
        this.logger.warn(`push ticket error: ${ticket.details?.error ?? ticket.message}`);
        if (ticket.details?.error === 'DeviceNotRegistered') dead.push(chunk[idx]!.id);
      }
    });
    // The device uninstalled the app or revoked permission: stop pushing to that token.
    if (dead.length) await this.prisma.pushToken.deleteMany({ where: { id: { in: dead } } });
    return accepted;
  }

  async sendWalkRequest(partnerId: string, payload: WalkRequestPayload) {
    await this.sendPush(
      partnerId,
      {
        title: `Walk Request: ${payload.petName}`,
        body: `${payload.durationMinutes} min walk · ${payload.distanceKm.toFixed(1)}km away · ₹${payload.partnerPayout}`,
        data: { type: 'walk:request', bookingId: payload.bookingId, expiresAt: payload.expiresAt, pickupAddress: payload.pickupAddress },
      },
      { type: 'booking.walk_request', sound: 'job' }
    );
  }

  /** A new grooming job a partner can accept: push with the job ringtone. */
  async sendGroomingRequest(partnerId: string, p: { bookingId: string; petName: string; petBreed: string; scheduledAt: string | null; addressLine: string; partnerPayout: number }) {
    const when = p.scheduledAt
      ? new Date(p.scheduledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
      : 'as soon as possible';
    await this.sendPush(
      partnerId,
      {
        title: `New grooming job: ${p.petName}`,
        body: `${p.petBreed} · ${when} · earn ₹${p.partnerPayout}`,
        data: { type: 'job:available', bookingId: p.bookingId },
      },
      { type: 'booking.grooming_request', sound: 'job' }
    );
  }

  // ── Devices ──────────────────────────────────────────────────────────────────

  async registerToken(userId: string, token: string, platform: string) {
    if (!EXPO_TOKEN_RE.test(token)) throw new BadRequestException('Invalid push token');
    if (!['ios', 'android', 'web'].includes(platform)) throw new BadRequestException('Invalid platform');
    // A device that signs in as someone else moves its token to the new account, so the previous user
    // stops receiving this device's notifications.
    await this.prisma.pushToken.upsert({
      where: { token },
      update: { userId, platform },
      create: { userId, token, platform },
    });
  }

  async removeToken(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { userId, token } });
  }

  // ── Inbox ────────────────────────────────────────────────────────────────────

  async getUserNotifications(userId: string, opts: { limit?: number; before?: string } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const before = opts.before ? new Date(opts.before) : null;
    return this.prisma.notification.findMany({
      where: { userId, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async unreadCount(userId: string) {
    return { count: await this.prisma.notification.count({ where: { userId, isRead: false } }) };
  }

  async markRead(notificationId: string, userId: string) {
    return this.prisma.notification.updateMany({ where: { id: notificationId, userId }, data: { isRead: true } });
  }

  async markAllRead(userId: string) {
    const r = await this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
    return { updated: r.count };
  }

  // ── Preferences ──────────────────────────────────────────────────────────────

  async getPreferences(userId: string) {
    const p = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    return { reminders: p?.reminders ?? true, tips: p?.tips ?? true };
  }

  async updatePreferences(userId: string, patch: { reminders?: unknown; tips?: unknown }) {
    const data: { reminders?: boolean; tips?: boolean } = {};
    for (const k of ['reminders', 'tips'] as const) {
      if (patch[k] === undefined) continue;
      if (typeof patch[k] !== 'boolean') throw new BadRequestException(`${k} must be true or false`);
      data[k] = patch[k] as boolean;
    }
    if (Object.keys(data).length === 0) return this.getPreferences(userId);
    try {
      await this.prisma.notificationPreference.upsert({ where: { userId }, update: data, create: { userId, ...data } });
    } catch (e) {
      // Two switches tapped at once on a new account: the other tap created the row first, so just change it.
      if ((e as { code?: string })?.code !== 'P2002') throw e;
      await this.prisma.notificationPreference.update({ where: { userId }, data });
    }
    return this.getPreferences(userId);
  }
}
