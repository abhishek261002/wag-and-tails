import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { WpJobsService } from '../wp/wp-jobs.service.js';
import { WpBookingsService } from '../wp/wp-bookings.service.js';
import { appRules } from '../wp/wp-link.js';
import { cancelledByUs, noPartnerPlan } from './cancellation-policy.js';

/**
 * When nobody accepts a booking (policy section 6): warn the customer, close what cannot wait, and tell the desk to call
 * about grooming at the appointment time. Also ends the wait after a groomer withdraws, when the customer has not chosen.
 * Each step is done once; the marker columns on the booking keep a repeated run from doing it twice.
 */
@Injectable()
export class NoPartnerService {
  private readonly logger = new Logger(NoPartnerService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private realtime: RealtimeGateway,
    private bookings: BookingsService,
    private wpJobs: WpJobsService,
    private wpBookings: WpBookingsService
  ) {}

  @Cron('*/1 * * * *')
  async tick() {
    if ((process.env['SCHEDULER_ENABLED'] ?? 'true') === 'false') return;
    await this.closeWalkNow().catch((e) => this.logger.error(`walk now: ${e.message}`));
    await this.laterWalks().catch((e) => this.logger.error(`later walks: ${e.message}`));
    await this.grooming().catch((e) => this.logger.error(`grooming: ${e.message}`));
    await this.withdrawalWaitEnded().catch((e) => this.logger.error(`withdrawal wait: ${e.message}`));
  }

  /** Walk Now: nobody accepted within the search time, so it closes with a "no walker found" message (6.1). */
  async closeWalkNow(now = new Date()) {
    const r = appRules();
    const stuck = await this.prisma.booking.findMany({
      where: { type: 'walking', status: 'searching_partner', partnerId: null, statusHistory: { none: { status: 'confirmed' } }, createdAt: { lte: new Date(now.getTime() - r.walkNowSearchMins * 60_000) } },
      select: { id: true, customerId: true, petName: true },
      take: 100,
    });
    for (const b of stuck) {
      const res = await this.prisma.booking.updateMany({ where: { id: b.id, status: 'searching_partner', partnerId: null }, data: { status: 'expired' } });
      if (!res.count) continue;
      await this.prisma.bookingStatusHistory.create({ data: { bookingId: b.id, status: 'expired', changedBy: b.customerId, note: `No walker accepted within ${r.walkNowSearchMins} minutes` } });
      this.realtime.emitToBooking(b.id, 'booking:status_changed', { bookingId: b.id, status: 'expired', updatedAt: now.toISOString() });
      await this.wpBookings.walkChanged(b.id, 'Cancelled').catch(() => {});
      await this.notifications.sendPush(b.customerId, {
        title: 'No walker free right now',
        body: `We could not find a walker for ${b.petName}. Please try again, or book a walk for later. You have not been charged.`,
        data: { type: 'walk:no_walker', bookingId: b.id },
      }).catch(() => {});
    }
    return stuck.length;
  }

  /** A walk booked for later: warn the customer a few hours before, close it an hour before (6.2, 6.3). */
  async laterWalks(now = new Date()) {
    const r = appRules();
    const open = await this.prisma.booking.findMany({
      where: { type: 'walking', status: { in: ['confirmed', 'needs_partner', 'searching_partner'] }, partnerId: null, scheduledAt: { not: null }, statusHistory: { some: { status: 'confirmed' } } },
      select: { id: true, customerId: true, petName: true, scheduledAt: true, createdAt: true, noPartnerWarnedAt: true },
      take: 200,
    });
    let done = 0;
    for (const b of open) {
      const plan = noPartnerPlan({ service: 'walking', walkKind: 'later', createdAt: b.createdAt, scheduledAt: b.scheduledAt }, r);
      if (plan.closeAt && plan.closeAt <= now) {
        const full = await this.bookings.loadForCancel(b.id);
        if (full.partnerId || !['confirmed', 'needs_partner', 'searching_partner'].includes(full.status)) continue;
        await this.bookings.cancelWithDecision(full, b.customerId, 'system', 'No walker was free, so we closed this walk. Nothing is charged.', cancelledByUs(0), 'late_cancel', { by: 'Wag & Tails' });
        await this.notifications.sendPush(b.customerId, {
          title: 'Sorry, no walker was free',
          body: `We could not find a walker for ${b.petName}'s walk, so it is closed and nothing is charged. Please book another time.`,
          data: { type: 'walk:no_walker', bookingId: b.id },
        }).catch(() => {});
        done++;
        continue;
      }
      // Warn once, unless the walk was booked after the warning time already passed.
      if (plan.warnAt && plan.warnAt <= now && b.createdAt <= plan.warnAt && !b.noPartnerWarnedAt) {
        const res = await this.prisma.booking.updateMany({ where: { id: b.id, noPartnerWarnedAt: null }, data: { noPartnerWarnedAt: now } });
        if (res.count) {
          await this.notifications.sendPush(b.customerId, {
            title: 'No walker yet',
            body: `No walker has accepted ${b.petName}'s walk yet. We are still looking.`,
            data: { type: 'walk:no_walker_yet', bookingId: b.id },
          }).catch(() => {});
          done++;
        }
      }
    }
    return done;
  }

  /** Grooming: warn the customer 4 hours before; at the appointment time the desk is told to call (6.4, 6.5). */
  async grooming(now = new Date()) {
    const r = appRules();
    const open = await this.prisma.booking.findMany({
      where: { type: 'grooming', status: { in: ['confirmed', 'needs_partner'] }, partnerId: null, deskGroomer: null, scheduledAt: { not: null } },
      select: { id: true, customerId: true, petName: true, scheduledAt: true, createdAt: true, noPartnerWarnedAt: true, noPartnerCallFlagAt: true, withdrawChoice: true },
      take: 200,
    });
    let done = 0;
    for (const b of open) {
      const plan = noPartnerPlan({ service: 'grooming', createdAt: b.createdAt, scheduledAt: b.scheduledAt }, r);
      if (plan.warnAt && plan.warnAt <= now && b.createdAt <= plan.warnAt && !b.noPartnerWarnedAt) {
        const res = await this.prisma.booking.updateMany({ where: { id: b.id, noPartnerWarnedAt: null }, data: { noPartnerWarnedAt: now } });
        if (res.count) {
          await this.notifications.sendPush(b.customerId, {
            title: 'Still finding a groomer',
            body: `We are still finding a groomer for ${b.petName}'s booking. We will keep trying and call you if we need to agree a new time.`,
            data: { type: 'booking:no_partner_yet', bookingId: b.id },
          }).catch(() => {});
          done++;
        }
      }
      if (plan.deskCallAt && plan.deskCallAt <= now && !b.noPartnerCallFlagAt) {
        const res = await this.prisma.booking.updateMany({ where: { id: b.id, noPartnerCallFlagAt: null }, data: { noPartnerCallFlagAt: now } });
        if (res.count) {
          await this.wpJobs.flag(b.id, 'call_customer', 'The appointment time has come and no groomer accepted');
          done++;
        }
      }
    }
    return done;
  }

  /** The customer did not choose after the groomer withdrew: offer the job to everyone (the customer is told). */
  async withdrawalWaitEnded(now = new Date()) {
    const lapsed = await this.prisma.booking.findMany({
      where: { withdrawChoice: 'pending', withdrawChoiceBy: { lte: now }, partnerId: null, deskGroomer: null, status: 'needs_partner' },
      select: { id: true, customerId: true, petName: true },
      take: 100,
    });
    for (const b of lapsed) {
      const res = await this.prisma.booking.updateMany({ where: { id: b.id, withdrawChoice: 'pending' }, data: { withdrawChoice: 'find_someone', withdrawChoiceBy: null } });
      if (!res.count) continue;
      await this.prisma.bookingStatusHistory.create({ data: { bookingId: b.id, status: 'needs_partner', changedBy: b.customerId, note: 'No answer from the customer: offered to other partners' } });
      await this.wpJobs.announce(b.id);
      await this.notifications.sendPush(b.customerId, {
        title: 'Finding another groomer',
        body: `We are finding another groomer for ${b.petName}. You can still change the time or cancel with a full refund.`,
        data: { type: 'booking:dispatch_changed', bookingId: b.id },
      }).catch(() => {});
    }
    return lapsed.length;
  }
}
