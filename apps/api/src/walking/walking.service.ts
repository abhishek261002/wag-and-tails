import { Injectable, NotFoundException, ConflictException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { jobsForPartner, ownPartnerId } from '../auth/review-accounts.js';
import { MapsLocationService } from '../maps-location/maps-location.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { isLocationFilteringEnabled } from '../common/feature-flags.js';
import { BUSINESS_CONFIG } from '../common/config.js';
import { DispatchService, claimableBy } from '../bookings/dispatch.service.js';
import { busyPartners, gapMinutesFor, spanOf, whilePartnerFree } from '../bookings/partner-schedule.js';
import { CommissionService } from '../commission/commission.service.js';
import { loadCommissionPcts } from '../commission/queries.js';
import { splitJob } from '../commission/money.js';
import { addSeconds } from 'date-fns';
import { bookingCities, websiteCityName } from '../common/city.js';
import { splitByDuty } from '../partners/working-hours.js';
import { thin } from './walk-track.js';

function generateOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

@Injectable()
export class WalkingService {
  constructor(
    private prisma: PrismaService,
    private mapsService: MapsLocationService,
    private notificationsService: NotificationsService,
    private realtime: RealtimeGateway,
    private messagingService: MessagingService,
    private dispatch: DispatchService,
    private commission: CommissionService
  ) {}

  async getPricing() {
    return this.prisma.walkPricing.findMany({ where: { isActive: true }, orderBy: { durationMinutes: 'asc' } });
  }

  async searchNearbyPartners(bookingId: string) {
    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { address: true },
    });

    if (!booking.address) throw new NotFoundException('Booking address not found');

    // A walk reserved for one chosen walker goes to that walker only.
    if (booking.assignmentMode === 'specific') {
      const expiresAt = await this.dispatch.openRequestWindow(bookingId);
      await this.dispatch.notifyRequestedPartner(bookingId);
      return { partnersNotified: 1, expiresAt };
    }

    const locationFilteringEnabled = isLocationFilteringEnabled();

    // City-based dispatch in production: every online, walking-mode partner
    // assigned to the booking's city gets notified — no radius involved.
    // The dev bypass keeps using findNearbyPartners (which itself already
    // ignores distance when the flag is off) purely so local test accounts
    // don't need matching city AND lat/lng data.
    const nearbyPartners = locationFilteringEnabled
      ? await this.mapsService.findPartnersInCity(bookingCities(booking.address.city, await websiteCityName(this.prisma, booking.wpCityId)))
      : await this.mapsService.findNearbyPartners(booking.address.lat, booking.address.lng, 15);

    const walkers = nearbyPartners.filter((p) =>
      p.modes.includes('walking') && p.isOnline
    );
    // Working hours limit who is rung for a walk booked for a set time. A walk wanted right now has no set time, so it is
    // never held back: the walker chose to be online. Off-duty walkers still see it in Open jobs.
    // ("Walk now" stores the booking time as the time it was made; a scheduled walk is booked at least an hour ahead.)
    const wantedNow = !booking.scheduledAt || booking.scheduledAt.getTime() - booking.createdAt.getTime() < 30 * 60_000;
    const { onDuty } = await splitByDuty(this.prisma, walkers.map((p) => p.id), wantedNow ? null : booking.scheduledAt, true);
    const busy = await busyPartners(this.prisma, [...onDuty], spanOf(booking), await gapMinutesFor(this.prisma, booking));
    const own = await ownPartnerId(this.prisma, booking.customerId);
    const eligiblePartners = walkers.filter((p) => onDuty.has(p.id) && !busy.has(p.id) && p.id !== own);

    // Notify each partner of the walk request
    const expiresAt = addSeconds(new Date(), BUSINESS_CONFIG.WALK_REQUEST_EXPIRY_SECONDS);
    const commonPayload = {
      bookingId,
      petName: booking.petName,
      petBreed: booking.petBreed,
      durationMinutes: booking.durationMinutes ?? 30,
      customerName: 'Customer',
      customerRating: 4.8,
      pickupAddress: booking.addressLine,
      expiresAt: expiresAt.toISOString(),
    };

    const pcts = await loadCommissionPcts(this.prisma, eligiblePartners.map((p) => p.id));
    const payAt = (pct: number) => Math.round(splitJob(Number(booking.subtotal), 0, pct).partnerShareAmount);

    if (!locationFilteringEnabled) {
      // v1/dev bypass: push notifications still go to the (now
      // distance-unfiltered, via findNearbyPartners) eligible list, but the
      // realtime event broadcasts to every connected partner via the
      // `role:partner` room instead of per-user targeting — see
      // PaymentsService.dispatchGroomingBooking for the grooming equivalent
      // and how to restore production targeting.
      for (const partner of eligiblePartners) {
        await this.notificationsService.sendWalkRequest(partner.id, { ...commonPayload, partnerPayout: payAt(pcts.of(partner.id)), distanceKm: partner.distanceKm });
      }
      this.realtime.emitToRole('partner', 'walk:request_sent', { ...commonPayload, partnerPayout: payAt(pcts.standard), distanceKm: 0 });
      return { partnersNotified: eligiblePartners.length, expiresAt };
    }

    // Every walking-mode partner in the booking's city gets notified — no
    // cap, since dispatch is city-wide rather than nearest-N by distance.
    for (const partner of eligiblePartners) {
      const payload = { ...commonPayload, partnerPayout: payAt(pcts.of(partner.id)), distanceKm: partner.distanceKm };
      await this.notificationsService.sendWalkRequest(partner.id, payload);
      // Push notifications land even when the app is backgrounded; this
      // realtime event is what drives the in-app incoming-job popup while
      // the partner is online and actively looking at the Jobs screen.
      this.realtime.emitToUser(partner.id, 'walk:request_sent', payload);
    }

    return { partnersNotified: eligiblePartners.length, expiresAt };
  }

  async acceptWalkRequest(bookingId: string, partnerId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');
    // A walk a walker gave back waits at "needs_partner" (the generic release), so another walker must be able to take it too.
    const open = ['searching_partner', 'needs_partner'];
    if (!open.includes(booking.status) || booking.partnerId) {
      throw new ConflictException({ code: 'JOB_TAKEN', message: 'Walk request no longer available' });
    }
    const me = await this.prisma.partnerProfile.findUnique({ where: { userId: partnerId } });
    if (!me || me.status !== 'approved') throw new ForbiddenException('Your account must be approved before you can accept walks');
    if (!me.modes.includes('walking')) throw new ForbiddenException('Your profile is not set up for walking jobs');
    await this.commission.assertCanTakeJobs(partnerId);

    // Conditional update: of several walkers accepting at once, exactly one row matches. A walk
    // reserved for someone else never matches.
    const startOtp = generateOtp();
    const allowed = await jobsForPartner(this.prisma, partnerId);
    const claimed = await whilePartnerFree(this.prisma, partnerId, bookingId,
      (f) => `You have a job at ${f.jobAt}. With ${f.gapMinutes} minutes to travel you are free from ${f.freeFrom}.`,
      (tx) => tx.booking.updateMany({
        where: { id: bookingId, status: { in: open as any }, partnerId: null, ...claimableBy(partnerId), ...allowed },
        data: { partnerId, status: 'accepted', startOtp },
      }));
    if (claimed.count === 0) {
      throw new ConflictException({ code: 'JOB_TAKEN', message: 'This walk was just taken or is reserved for another walker' });
    }
    await this.prisma.bookingStatusHistory.create({
      data: { bookingId, status: 'accepted', changedBy: partnerId, note: 'Partner accepted walk request' },
    });
    await this.commission.applyClaimPricing(bookingId, partnerId);
    const updated = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });

    // Notify customer
    await this.notificationsService.sendPush(booking.customerId, {
      title: 'Walker found',
      body: 'A walker has accepted your walk request and is on the way.',
      data: { bookingId, type: 'walk:accepted' },
    });

    // Chat opens the moment the walk is accepted, mirroring
    // PartnersService.claimJob for grooming bookings.
    await this.messagingService.getOrCreateConversation(bookingId, partnerId);

    const partner = await this.prisma.partnerProfile.findUnique({
      where: { userId: partnerId },
      include: { user: { include: { profile: true } } },
    });
    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId,
      status: 'accepted',
      partnerId,
      partnerName: partner?.user.profile
        ? `${partner.user.profile.firstName} ${partner.user.profile.lastName}`
        : 'Your walker',
      updatedAt: updated.updatedAt.toISOString(),
    });

    return updated;
  }

  /** The "search again" button may only act on the caller's own walk. */
  async assertCustomerOwns(bookingId: string, customerId: string) {
    const own = await this.prisma.booking.findFirst({ where: { id: bookingId, customerId }, select: { id: true } });
    if (!own) throw new NotFoundException('Booking not found');
  }

  /**
   * A dog walk's path for the map: every recorded position (thinned to 400 for a long walk), how far it went, where
   * the walker is now and the home it started from. Only the customer, the walker, or staff may see it.
   */
  async getTrack(bookingId: string, user: { sub: string; role?: string }) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true, type: true, status: true, customerId: true, partnerId: true, durationMinutes: true, sessionStartedAt: true,
        address: { select: { lat: true, lng: true } },
        walkSession: { select: { id: true, startedAt: true, endedAt: true, distanceMeters: true, durationSeconds: true } },
      },
    });
    const staff = user.role === 'staff' || user.role === 'admin';
    if (!booking || booking.type !== 'walking' || (!staff && booking.customerId !== user.sub && booking.partnerId !== user.sub)) {
      throw new NotFoundException('Walk not found');
    }
    const s = booking.walkSession;
    const points = s
      ? await this.prisma.walkLocationPoint.findMany({ where: { sessionId: s.id }, orderBy: { recordedAt: 'asc' }, select: { lat: true, lng: true, recordedAt: true } })
      : [];
    const live = ['partner_on_the_way', 'arrived', 'in_progress'].includes(booking.status);
    const loc = live && booking.partnerId ? await this.prisma.partnerLocation.findUnique({ where: { partnerId: booking.partnerId } }) : null;
    return {
      bookingId: booking.id,
      status: booking.status,
      durationMinutes: booking.durationMinutes ?? null,
      startedAt: (s?.startedAt ?? booking.sessionStartedAt)?.toISOString() ?? null,
      endedAt: s?.endedAt?.toISOString() ?? null,
      distanceMeters: Math.round(s?.distanceMeters ?? 0),
      durationSeconds: s?.durationSeconds ?? null,
      home: booking.address ? { lat: booking.address.lat, lng: booking.address.lng } : null,
      current: loc ? { lat: loc.lat, lng: loc.lng, at: loc.updatedAt.toISOString() } : null,
      points: thin(points, 400).map((p) => ({ lat: p.lat, lng: p.lng, at: p.recordedAt.toISOString() })),
    };
  }

  async addLocationPoint(sessionId: string, partnerId: string, lat: number, lng: number) {
    // Only the walker of this live walk may add points to its track.
    const session = await this.prisma.walkSession.findFirst({ where: { id: sessionId, partnerId, endedAt: null }, select: { id: true } });
    if (!session) throw new NotFoundException('No live walk of yours with this id');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException('Invalid location');
    return this.prisma.walkLocationPoint.create({
      data: { sessionId, lat, lng, recordedAt: new Date() },
    });
  }
}
