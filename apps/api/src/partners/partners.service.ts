import { workingHours } from './hours-input.js';
import {
  Logger,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isOwnUpload, ownUploadOrNull } from '../common/own-upload.js';
import { isReviewPartner, jobsForPartner } from '../auth/review-accounts.js';
import { canSetOff } from '../common/scheduling.js';
import { timeRulesOff } from '../common/time-rules.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { DispatchService, claimableBy } from '../bookings/dispatch.service.js';
import { gapMinutesFor, heldJobs, spanOf, tooClose, whilePartnerFree } from '../bookings/partner-schedule.js';
import { CommissionService } from '../commission/commission.service.js';
import { expectedPayout } from '../commission/money.js';
import { loadSettings } from '../commission/queries.js';
import { TrackingService } from '../routing/tracking.service.js';
import { isLocationFilteringEnabled } from '../common/feature-flags.js';
import { bookingCities, servesCity, websiteCityName } from '../common/city.js';
import { BUSINESS_CONFIG } from '../common/config.js';
import { BookingType, PartnerEmploymentType, PartnerStatus, PetSpecies, Prisma } from '@prisma/client';
import { WpJobsService, RELEASED_NOTE } from '../wp/wp-jobs.service.js';
import { WpBookingsService } from '../wp/wp-bookings.service.js';
import { appRules } from '../wp/wp-link.js';
import { ModuleRef } from '@nestjs/core';
import { nextStep } from '../walking/walk-track.js';
import { WrongTries } from '../common/wrong-tries.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { CancelMoneyService } from '../policy/cancel-money.service.js';
import {
  PARTNER_STOP_REASONS, PARTNER_WITHDRAW_REASONS, customerUnavailable, partnerWithdraw, serviceStopped, round2, type StopKind,
} from '../policy/cancellation-policy.js';

// A partner may report "customer not available" only after waiting this long at the door.
export const NO_SHOW_WAIT_MINUTES = () => Number(process.env['NO_SHOW_WAIT_MINUTES'] ?? appRules().noShowMins);
// Flags that a partner taking the job settles (the desk no longer needs to act).
const CLEARED_BY_CLAIM = ['no_partner', 'released', 'reconfirm_lapsed', 'chosen_unavailable'];

const MAX_JOB_PHOTOS = 10;
// Photos and videos of a groomer's tools, reviewed by staff before approval.
export const TOOL_MEDIA_RULES = { minPhotos: 3, maxPhotos: 10, maxVideos: 3 } as const;

// Photos come from our own upload endpoint (/files/upload -> /uploads/...); never accept device-local URIs.
const isStoredPhotoUrl = isOwnUpload;

function generateOtp(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function parseEmploymentType(v: unknown): PartnerEmploymentType {
  if (v !== 'team' && v !== 'freelancer') throw new BadRequestException('Choose whether this partner is on your team or a freelancer');
  return v;
}

// A walk request nobody has accepted stays on a walker's open-jobs list for this long after walkers were first alerted,
// so a walker who comes online a little late still sees it. It only controls the list; it never cancels a booking.
export const WAITING_WALK_LIST_MINUTES = 30;

/** Where a partner's earnings go: a UPI ID or a bank account. Saving one clears the other, so there is never a doubt. */
function payToData(input: unknown) {
  const p = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  if (p['type'] === 'upi') {
    const upiId = text(p['upiId']);
    if (upiId.length > 100 || !/^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$/.test(upiId)) throw new BadRequestException('Enter a valid UPI ID, like name@bank.');
    return { upiId, bankAccountName: null, bankAccountNumber: null, ifscCode: null };
  }
  if (p['type'] !== 'bank') throw new BadRequestException('Choose a bank account or a UPI ID.');
  const bankAccountName = text(p['name']).replace(/\s+/g, ' ');
  const bankAccountNumber = text(p['account']).replace(/\s/g, '');
  const ifscCode = text(p['ifsc']).toUpperCase();
  if (bankAccountName.length < 2 || bankAccountName.length > 100) throw new BadRequestException('Enter the name on the bank account.');
  if (!/^\d{6,20}$/.test(bankAccountNumber)) throw new BadRequestException('Enter a valid account number.');
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) throw new BadRequestException('Enter a valid IFSC code, like HDFC0001234.');
  return { bankAccountName, bankAccountNumber, ifscCode, upiId: null };
}

@Injectable()
export class PartnersService {
  /** The customer's start and end codes have 4 digits, so guessing them is cut short. */
  private codeTries = new WrongTries();

  private checkCode(bookingId: string, expected: string | null, given: string) {
    const wait = this.codeTries.waitMinutes(bookingId);
    if (wait) throw new BadRequestException(`Too many wrong codes. Please try again in ${wait} minute${wait === 1 ? '' : 's'}, or call our team.`);
    if (!expected || expected !== given) {
      this.codeTries.wrong(bookingId);
      throw new BadRequestException('Incorrect code');
    }
    this.codeTries.right(bookingId);
  }

  private readonly logger = new Logger(PartnersService.name);

  constructor(
    private prisma: PrismaService,
    private realtime: RealtimeGateway,
    private notificationsService: NotificationsService,
    private messagingService: MessagingService,
    private dispatch: DispatchService,
    private commission: CommissionService,
    private tracking: TrackingService,
    private wpJobs: WpJobsService,
    private wpBookings: WpBookingsService,
    private bookingsService: BookingsService,
    private money: CancelMoneyService,
    private moduleRef: ModuleRef
  ) {}

  async getProfile(partnerId: string) {
    const partner = await this.prisma.partnerProfile.findUnique({
      where: { userId: partnerId },
      include: {
        user: { include: { profile: true } },
        availability: true,
        neighborhoods: { include: { neighborhood: true } },
      },
    });
    if (!partner) throw new NotFoundException('Partner profile not found');
    const { passwordHash, ...user } = partner.user;
    const { aadhaarRefHash: _h, aadhaarNumber: _n, aadhaarEnc: _e, aadhaarNumHash: _nh, aadhaarFrontFile: _ff, aadhaarBackFile: _bf, ...safe } = partner;
    return { ...safe, user };
  }

  // Partners may only change these fields themselves. Everything else (status, rating, KYC data,
  // approval fields, job counts...) is controlled by staff or the system, so the request body is
  // whitelisted field by field instead of being handed to Prisma as-is.
  async updateProfile(partnerId: string, body: Record<string, unknown>) {
    const data: Prisma.PartnerProfileUpdateInput = {};
    const str = (v: unknown, max: number, field: string) => {
      if (typeof v !== 'string' || v.length > max) throw new BadRequestException(`${field} is invalid`);
      return v.trim();
    };

    if (body['serviceRadiusKm'] !== undefined) {
      const n = Number(body['serviceRadiusKm']);
      if (!Number.isInteger(n) || n < 1 || n > 50) throw new BadRequestException('serviceRadiusKm must be between 1 and 50');
      data.serviceRadiusKm = n;
    }
    if (body['modes'] !== undefined) {
      const modes = body['modes'];
      if (!Array.isArray(modes) || modes.length === 0 || !modes.every((m) => m === 'grooming' || m === 'walking')) {
        throw new BadRequestException('modes must be a non-empty list of grooming/walking');
      }
      data.modes = Array.from(new Set(modes as string[]));
    }
    if (body['petSpecies'] !== undefined) {
      const sp = body['petSpecies'];
      if (!Array.isArray(sp) || sp.length === 0 || !sp.every((x) => x === 'dog' || x === 'cat')) {
        throw new BadRequestException('petSpecies must be a non-empty list of dog/cat');
      }
      data.petSpecies = Array.from(new Set(sp as string[]));
    }
    if (body['city'] !== undefined) data.city = str(body['city'], 80, 'city');
    if (body['bio'] !== undefined) data.bio = str(body['bio'], 500, 'bio');
    if (body['address'] !== undefined) data.address = str(body['address'], 300, 'address');
    if (body['photoUrl'] !== undefined) data.photoUrl = ownUploadOrNull(body['photoUrl']);
    if (body['bankAccountNumber'] !== undefined) {
      const v = str(body['bankAccountNumber'], 20, 'bankAccountNumber');
      if (!/^\d{6,20}$/.test(v)) throw new BadRequestException('bankAccountNumber is invalid');
      data.bankAccountNumber = v;
    }
    if (body['ifscCode'] !== undefined) {
      const v = str(body['ifscCode'], 11, 'ifscCode').toUpperCase();
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v)) throw new BadRequestException('ifscCode is invalid');
      data.ifscCode = v;
    }
    if (body['payTo'] !== undefined) Object.assign(data, payToData(body['payTo']));

    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update');
    const updated = await this.prisma.partnerProfile.update({ where: { userId: partnerId }, data });
    const { aadhaarRefHash: _h, aadhaarNumber: _n, aadhaarEnc: _e, aadhaarNumHash: _nh, aadhaarFrontFile: _ff, aadhaarBackFile: _bf, ...safe } = updated;
    return safe;
  }

  async setOnlineStatus(partnerId: string, online: boolean) {
    return this.prisma.partnerProfile.update({
      where: { userId: partnerId },
      data: { isOnline: online, lastSeenAt: new Date() },
    });
  }

  // One update per partner per second at most: a misbehaving client cannot flood the database or the sockets.
  private lastLocationAt = new Map<string, number>();

  async updateLocation(partnerId: string, lat: unknown, lng: unknown, heading?: unknown) {
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180 || (la === 0 && ln === 0)) {
      throw new BadRequestException('lat and lng must be a valid position');
    }
    let hd: number | null = null;
    if (heading !== undefined && heading !== null) {
      const h = Number(heading);
      if (!Number.isFinite(h)) throw new BadRequestException('heading must be a number');
      // Devices report -1 when they have no heading.
      hd = h >= 0 && h <= 360 ? h : null;
    }
    const now = Date.now();
    if (now - (this.lastLocationAt.get(partnerId) ?? 0) < 1000) return;
    this.lastLocationAt.set(partnerId, now);
    if (this.lastLocationAt.size > 5000) this.lastLocationAt.delete(this.lastLocationAt.keys().next().value as string);

    await this.prisma.partnerProfile.update({ where: { userId: partnerId }, data: { currentLat: la, currentLng: ln } });
    await this.prisma.partnerLocation.upsert({
      where: { partnerId },
      update: { lat: la, lng: ln, heading: hd, updatedAt: new Date() },
      create: { partnerId, lat: la, lng: ln, heading: hd },
    });

    // Broadcast to whichever booking this partner is actively on, so the customer's tracking screen (and the
    // partner's own) updates live instead of polling. While the partner is heading there, the update carries
    // an ETA and the distance left, so the customer sees "arriving in 8 min" without asking.
    const activeBooking = await this.prisma.booking.findFirst({
      where: { partnerId, status: { in: ['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'] } },
      select: { id: true, status: true, type: true, address: { select: { lat: true, lng: true } } },
    });
    if (activeBooking) {
      // A dog walk under way: the position becomes part of the walk's path, and the customer sees how far it has gone.
      const walked = activeBooking.status === 'in_progress' && activeBooking.type === 'walking'
        ? await this.recordWalkPoint(activeBooking.id, partnerId, la, ln).catch((e) => { this.logger.warn(`walk point not saved: ${(e as Error).message}`); return null; })
        : null;
      const heading = ['assigned', 'accepted', 'partner_on_the_way'].includes(activeBooking.status);
      const eta = heading && activeBooking.address
        ? this.tracking.etaFor(activeBooking.id, { lat: la, lng: ln }, { lat: activeBooking.address.lat, lng: activeBooking.address.lng })
        : null;
      this.realtime.emitToBooking(activeBooking.id, 'partner:location_updated', {
        partnerId,
        bookingId: activeBooking.id,
        lat: la,
        lng: ln,
        heading: hd,
        timestamp: new Date().toISOString(),
        ...(eta ? { etaSeconds: Math.round(eta.seconds), distanceMeters: Math.round(eta.meters), etaApproximate: eta.approximate } : {}),
        ...(walked != null ? { walkedMeters: Math.round(walked) } : {}),
      });
    }
  }

  /**
   * Adds the walker's position to the walk's path (GPS wobble and impossible jumps are skipped, see walk-track.ts) and
   * returns how far the walk has gone, in metres. Null when the walk has no session (it started before tracking existed).
   */
  private async recordWalkPoint(bookingId: string, partnerId: string, lat: number, lng: number): Promise<number | null> {
    const session = await this.prisma.walkSession.findFirst({ where: { bookingId, partnerId, endedAt: null }, select: { id: true, distanceMeters: true } });
    if (!session) return null;
    const last = await this.prisma.walkLocationPoint.findFirst({ where: { sessionId: session.id }, orderBy: { recordedAt: 'desc' }, select: { lat: true, lng: true, recordedAt: true } });
    const now = new Date();
    const step = nextStep(last ? { lat: last.lat, lng: last.lng, at: last.recordedAt.getTime() } : null, { lat, lng, at: now.getTime() });
    const sofar = session.distanceMeters ?? 0;
    if (!step.keep) return sofar;
    await this.prisma.walkLocationPoint.create({ data: { sessionId: session.id, lat, lng, recordedAt: now } });
    if (step.meters <= 0) return sofar;
    // A new session's distance is empty (NULL), and NULL + anything stays NULL in the database: set it the first time.
    const updated = await this.prisma.walkSession.update({ where: { id: session.id }, data: { distanceMeters: session.distanceMeters == null ? step.meters : { increment: step.meters } }, select: { distanceMeters: true } });
    return updated.distanceMeters ?? sofar + step.meters;
  }

  async getOpenJobs(partnerId: string) {
    const partner = await this.prisma.partnerProfile.findUnique({
      where: { userId: partnerId },
      include: { neighborhoods: true },
    });
    if (!partner || !partner.isOnline) return [];
    // A partner over their commission limit sees no jobs until they pay (see CommissionService).
    if (await this.commission.isBlocked(partnerId)) return [];

    // Jobs that need a partner and match this partner's mode and radius
    const myPct = await this.commissionPctOf(partnerId);
    const validModes = partner.modes.filter((m): m is BookingType =>
      Object.values(BookingType).includes(m as BookingType)
    );

    const openBookings = await this.prisma.booking.findMany({
      where: {
        type: { in: validModes },
        // Cats are groomed only, and not every groomer takes cats.
        petSpecies: { in: (partner.petSpecies as PetSpecies[]) },
        partnerId: null,
        AND: [
          {
            OR: [
              // Grooming (and any job waiting for a partner) that has not started yet.
              { status: 'needs_partner', scheduledAt: { gte: new Date() } },
              // Walk requests waiting for a walker (they sit at searching_partner and have no start time to wait for):
              // listed for a while after walkers were first alerted, so late arrivals see them too.
              { type: 'walking', status: 'searching_partner', statusHistory: { some: { status: 'searching_partner', changedAt: { gte: new Date(Date.now() - WAITING_WALK_LIST_MINUTES * 60_000) } } } },
              // A walk booked for later stays listed until its time comes (walkers see it as soon as it is booked).
              { type: 'walking', status: 'searching_partner', scheduledAt: { gte: new Date() }, statusHistory: { some: { status: 'confirmed' } } },
            ],
          },
          // Jobs a customer reserved for another partner are invisible to everyone else.
          claimableBy(partnerId),
          await jobsForPartner(this.prisma, partnerId),
          // A job this partner released goes to the others, not back to them (the desk can still assign them by hand).
          { statusHistory: { none: { changedBy: partnerId, note: { startsWith: RELEASED_NOTE } } } },
        ],
      },
      include: {
        pet: true,
        customer: { include: { profile: true } },
        address: true,
        addOns: { include: { addOn: true } },
        package: true,
      },
      orderBy: { scheduledAt: 'asc' },
      take: 60,
    });
    // Jobs that clash with one this partner already has (travel time included) are not offered to them.
    const spans = openBookings.map((b) => spanOf(b));
    const mine = openBookings.length
      ? (await heldJobs(this.prisma, [partnerId], { start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) })).get(partnerId) ?? []
      : [];
    const gap = mine.length ? await gapMinutesFor(this.prisma, { address: partner.city ? { city: partner.city } : null }) : 0;
    const fits = (b: (typeof openBookings)[number]) => !mine.some((j) => tooClose(j, spanOf(b), gap));

    // City match, not radius: operations run per-city (Kanpur, Lucknow,
    // Delhi) — a partner sees every open job in their own city, full stop.
    const lat = partner.currentLat ?? null;
    const lng = partner.currentLng ?? null;
    const locationFilteringEnabled = isLocationFilteringEnabled();

    // The website's name for a job's city can differ from the address's own (see bookingCities). Looked up in one
    // query, and only for jobs the address city does not already match: this list is read very often.
    const unmatched = locationFilteringEnabled
      ? openBookings.filter((b) => !!b.wpCityId && !servesCity(partner.city, bookingCities(b.address?.city)))
      : [];
    const wpNames = new Map<string, string>(unmatched.length
      ? (await this.prisma.wpCity.findMany({ where: { id: { in: [...new Set(unmatched.map((b) => b.wpCityId!))] } }, select: { id: true, name: true } }))
        .map((c) => [c.id, c.name] as const)
      : []);

    return openBookings
      .filter(fits)
      .filter((b) => {
        // v1/dev bypass: every open job is visible to every online,
        // mode-matched partner regardless of city. Set
        // ENABLE_LOCATION_FILTERING=true (or unset it) to restore the
        // real per-city matching below.
        if (!locationFilteringEnabled) return true;
        if (!b.address) return true;
        // No city on file for this partner yet — conservatively show
        // nothing rather than guess, rather than the old radius fallback
        // of "show it anyway" when location data was missing.
        if (!partner.city) return false;
        return servesCity(partner.city, bookingCities(b.address.city, wpNames.get(b.wpCityId ?? '')));
      })
      .slice(0, 20)
      .map((b) => ({
        bookingId: b.id,
        type: b.type,
        petName: b.petName,
        petSpecies: b.petSpecies,
        petBreed: b.petBreed,
        petSize: b.petSize,
        petWeightKg: b.pet?.weightKg ?? null,
        petCareNotes: b.petCareNotes,
        customerName: b.customer?.profile
          ? `${b.customer.profile.firstName} ${b.customer.profile.lastName}`
          : 'Customer',
        customerRating: 4.8,
        addressLine: b.addressLine,
        distanceKm: (lat != null && b.address) ? this.haversineKm(lat, lng!, b.address.lat, b.address.lng) : 0,
        scheduledAt: b.scheduledAt,
        packageName: b.package?.name,
        addOns: b.addOns.map((a) => a.addOn.name),
        durationMinutes: b.durationMinutes,
        partnerPayout: Math.round(expectedPayout(b, myPct)),
        status: b.status,
        isDirectRequest: b.assignmentMode === 'specific',
        requestExpiresAt: b.requestExpiresAt,
        petAggression: b.petAggression,
        source: b.wpSource ?? 'App',
        bookingRef: b.wpRef,
        salaried: partner.employmentType === 'team',
      }));
  }

  // The chosen partner declines a direct request. The customer is told and picks someone else.
  async rejectJob(bookingId: string, partnerId: string) {
    const res = await this.prisma.booking.updateMany({
      where: {
        id: bookingId,
        assignmentMode: 'specific',
        requestedPartnerId: partnerId,
        partnerId: null,
        requestOutcome: null,
        status: { in: ['needs_partner', 'searching_partner'] },
      },
      data: { requestOutcome: 'rejected' },
    });
    if (res.count === 0) throw new NotFoundException('No pending request from this customer for you');
    await this.dispatch.notifyRejected(bookingId);
    return { rejected: true };
  }

  async claimJob(bookingId: string, partnerId: string) {
    const [partner, booking] = await Promise.all([
      this.prisma.partnerProfile.findUnique({ where: { userId: partnerId } }),
      this.prisma.booking.findUnique({ where: { id: bookingId }, include: { address: true } }),
    ]);
    if (!partner || partner.status !== 'approved') {
      throw new ForbiddenException('Your account must be approved before you can accept jobs');
    }
    await this.commission.assertCanTakeJobs(partnerId);
    // A walk request waits at searching_partner and is accepted through the walking flow (own start code, own messages).
    // Older app versions call this endpoint for every job, so it hands walks over rather than answering "taken".
    if (booking?.type === 'walking' && booking.status === 'searching_partner' && !booking.partnerId) {
      const { WalkingService } = await import('../walking/walking.service.js');
      return this.moduleRef.get(WalkingService, { strict: false }).acceptWalkRequest(bookingId, partnerId) as any;
    }
    if (!booking || booking.status !== 'needs_partner' || booking.partnerId || booking.deskGroomer) {
      throw new ConflictException({ code: 'JOB_TAKEN', message: 'This job is no longer available' });
    }
    if (!partner.modes.includes(booking.type)) {
      throw new ForbiddenException(`Your profile is not set up for ${booking.type} jobs`);
    }
    if (booking.withdrawChoice === 'pending' || booking.withdrawChoice === 'new_time') {
      throw new ConflictException({ code: 'JOB_ON_HOLD', message: 'The customer is choosing what to do next. Please check again soon.' });
    }
    if (booking.assignmentMode === 'specific' && booking.requestedPartnerId !== partnerId) {
      throw new ConflictException({ code: 'JOB_RESERVED', message: 'The customer chose another partner for this job' });
    }
    const gaveUp = await this.prisma.bookingStatusHistory.findFirst({ where: { bookingId, changedBy: partnerId, note: { startsWith: RELEASED_NOTE } }, select: { id: true } });
    if (gaveUp) throw new ConflictException({ code: 'JOB_RELEASED', message: 'You released this job, so it is offered to other partners' });
    if (!(partner.petSpecies as string[]).includes(booking.petSpecies)) {
      throw new ForbiddenException(`You do not take ${booking.petSpecies} bookings`);
    }
    if (isLocationFilteringEnabled() && booking.address && partner.city
      && !servesCity(partner.city, bookingCities(booking.address.city, await websiteCityName(this.prisma, booking.wpCityId)))) {
      throw new ForbiddenException('This job is outside your service city');
    }

    // Conditional update: of any number of partners tapping "Accept" at once, exactly one row matches.
    const startOtp = generateOtp();
    const allowed = await jobsForPartner(this.prisma, partnerId);
    const claimed = await whilePartnerFree(this.prisma, partnerId, bookingId,
      (f) => `You have a job at ${f.jobAt}. With ${f.gapMinutes} minutes to travel you are free from ${f.freeFrom}.`,
      (tx) => tx.booking.updateMany({
        where: { id: bookingId, status: 'needs_partner', partnerId: null, ...claimableBy(partnerId), ...allowed },
        data: { partnerId, status: 'assigned', startOtp, reconfirmBy: null, lateFlaggedAt: null },
      }));
    if (claimed.count === 0) {
      throw new ConflictException({ code: 'JOB_TAKEN', message: 'Another partner just accepted this job' });
    }
    await this.prisma.bookingStatusHistory.create({
      data: { bookingId, status: 'assigned', changedBy: partnerId, note: 'Partner claimed job' },
    });
    // Price the job for this partner (their discount, if valid right now, and their commission split).
    await this.commission.applyClaimPricing(bookingId, partnerId);
    const updated = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });

    if (updated.staffFlag && CLEARED_BY_CLAIM.includes(updated.staffFlag)) {
      await this.prisma.booking.update({ where: { id: bookingId }, data: { staffFlag: null, staffFlagNote: null, staffFlagAt: null } });
    }
    await this.notifyAssigned(bookingId, partnerId);
    await this.wpJobs.jobChanged(bookingId, { transition: true });
    if (updated.type === 'walking') await this.wpBookings.walkChanged(bookingId, 'Walker assigned');
    // Chat opens the moment a job is claimed, not on-demand when someone
    // first opens the messaging screen — so both sides can message from
    // the instant the partner is assigned.
    await this.messagingService.getOrCreateConversation(bookingId, partnerId);
    return updated;
  }

  // Before-photos must be on file before the start code can be entered. Photos are uploaded through
  // /files/upload first; this attaches their stored URLs to the booking.
  async addBeforePhotos(bookingId: string, partnerId: string, urls: unknown) {
    if (!Array.isArray(urls) || urls.length === 0 || !urls.every(isStoredPhotoUrl)) {
      throw new BadRequestException('Send the uploaded photo URLs');
    }
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, partnerId, status: { in: ['assigned', 'partner_on_the_way', 'arrived'] } },
      select: { beforePhotos: true },
    });
    if (!booking) throw new NotFoundException('Job not found or not open for photos');
    const merged = [...new Set([...booking.beforePhotos, ...urls])];
    if (merged.length > MAX_JOB_PHOTOS) throw new BadRequestException(`At most ${MAX_JOB_PHOTOS} before-photos per job`);
    const updated = await this.prisma.booking.update({ where: { id: bookingId }, data: { beforePhotos: merged }, select: { beforePhotos: true } });
    return { beforePhotos: updated.beforePhotos };
  }

  /**
   * Move a job to its next step exactly once. Two taps (or two requests) at the same moment both pass the earlier
   * "is it in the right state?" read; only the update that still finds the old state wins, the other is refused
   * instead of doing the step twice (double pushes, double history, a second end code, a second settlement).
   */
  private async advanceOnce(bookingId: string, partnerId: string, from: string[], data: Record<string, unknown>, history: { status: string; note: string }) {
    const res = await this.prisma.booking.updateMany({ where: { id: bookingId, partnerId, status: { in: from as any } }, data: data as any });
    if (res.count === 0) throw new ConflictException({ code: 'ALREADY_DONE', message: 'This step was already done. Refresh the job.' });
    await this.prisma.bookingStatusHistory.create({ data: { bookingId, status: history.status, changedBy: partnerId, note: history.note } });
    return this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
  }

  private async notifyAssigned(bookingId: string, partnerId: string) {
    const partner = await this.prisma.partnerProfile.findUnique({
      where: { userId: partnerId },
      include: { user: { include: { profile: true } } },
    });
    const partnerName = partner?.user.profile
      ? `${partner.user.profile.firstName} ${partner.user.profile.lastName}`
      : 'Your partner';

    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId,
      status: 'assigned',
      partnerId,
      partnerName,
      updatedAt: new Date().toISOString(),
    });
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true, petName: true, type: true } });
    if (b && b.type === 'grooming') await this.tellCustomer(b.customerId, bookingId, 'assigned', 'Groomer assigned', `${partnerName} will groom ${b.petName}. Open the booking for details.`);
  }

  /**
   * A notification for each step of a visit. Only the login code goes out on WhatsApp for certain (the other WhatsApp
   * messages need their own approved templates), so the app has to tell the customer itself.
   */
  private async tellCustomer(customerId: string, bookingId: string, step: string, title: string, body: string) {
    await this.notificationsService.sendPush(customerId, { title, body, data: { type: `booking:${step}`, bookingId } }).catch(() => {});
  }

  /** The platform fee this partner is on (0 for salaried team members). */
  private async commissionPctOf(partnerId: string) {
    const [partner, settings] = await Promise.all([
      this.prisma.partnerProfile.findUnique({ where: { userId: partnerId }, select: { commissionPct: true, employmentType: true } }),
      loadSettings(this.prisma),
    ]);
    if (partner?.employmentType === 'team') return 0;
    return partner?.commissionPct == null ? settings.defaultCommissionPct : Number(partner.commissionPct);
  }

  async getMyJobs(partnerId: string, status?: string) {
    const myPct = await this.commissionPctOf(partnerId);
    const me = await this.prisma.partnerProfile.findUnique({ where: { userId: partnerId }, select: { employmentType: true } });
    const where: Record<string, unknown> = { partnerId };
    // The app asks for this every 30 seconds: everything still to do, and finished jobs of the last 90 days only.
    // The full history is under Earnings, "All jobs" (getEarningsJobs).
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    if (status) where['status'] = status;
    else where['OR'] = [{ status: { notIn: ['completed', 'cancelled'] } }, { scheduledAt: { gte: since } }, { createdAt: { gte: since } }];

    const bookings = await this.prisma.booking.findMany({
      where,
      include: {
        pet: { include: { careNotes: { orderBy: { createdAt: 'desc' }, take: 3 } } },
        customer: { include: { profile: true } },
        address: true,
        addOns: { include: { addOn: true } },
        package: { include: { items: true } },
      },
      orderBy: { scheduledAt: 'asc' },
    });

    // Flattened to the same card shape getOpenJobs() returns, since both
    // feed the same list-card components on the partner app (which key
    // navigation off `bookingId`, not Prisma's raw `id`).
    return bookings.map((b) => ({
      bookingId: b.id,
      type: b.type,
      petName: b.petName,
      petSpecies: b.petSpecies,
      petBreed: b.petBreed,
      petSize: b.petSize,
      petWeightKg: b.pet?.weightKg ?? null,
      petCareNotes: b.petCareNotes,
      customerName: b.customer?.profile
        ? `${b.customer.profile.firstName} ${b.customer.profile.lastName}`
        : 'Customer',
      customerRating: 4.8,
      addressLine: b.addressLine,
      distanceKm: 0,
      scheduledAt: b.scheduledAt,
      packageName: b.package?.name,
      addOns: b.addOns.map((a) => a.addOn.name),
      durationMinutes: b.durationMinutes,
      // Once a job is accepted its share is on the booking; it is paid on the value before any discount.
      partnerPayout: Math.round(b.partnerShareAmount != null ? Number(b.partnerShareAmount) : expectedPayout(b, myPct)),
      salaried: me?.employmentType === 'team',
      status: b.status,
      completedAt: b.completedAt,
      petAggression: b.petAggression,
      source: b.wpSource ?? 'App',
      bookingRef: b.wpRef,
      total: Number(b.total),
      paymentStatus: b.paymentStatus,
      reconfirmBy: b.reconfirmBy,
      staffFlag: b.staffFlag,
      staffFlagNote: b.staffFlagNote,
    }));
  }

  // Mirrors Uber's flow: assigned/accepted -> on the way -> arrived (OTP
  // shown to customer, entered by partner) -> in progress -> completed.
  // Each step broadcasts to the booking room so both apps' live-tracking
  // screens update without polling.

  async markOnTheWay(bookingId: string, partnerId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, partnerId, status: { in: ['assigned', 'accepted'] } },
    });
    if (!booking) throw new NotFoundException('Assigned job not found');
    // Not on an earlier day than the booking. App store reviewers must be able to try a whole job at any time.
    if (!canSetOff(booking.scheduledAt) && !timeRulesOff() && !(await isReviewPartner(this.prisma, partnerId))) {
      const day = booking.scheduledAt!.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
      throw new ConflictException({ code: 'TOO_EARLY', message: `This job is on ${day}. You can start it on that day.` });
    }

    const updated = await this.advanceOnce(bookingId, partnerId, ['assigned', 'accepted'], {
      status: 'partner_on_the_way',
      reconfirmBy: null,
      ...(booking.staffFlag === 'late' ? { staffFlag: null, staffFlagNote: null, staffFlagAt: null } : {}),
    }, { status: 'partner_on_the_way', note: 'Partner is on the way' });

    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId, status: 'partner_on_the_way', partnerId, updatedAt: updated.updatedAt.toISOString(),
    });
    const who = booking.type === 'walking' ? 'walker' : 'groomer';
    await this.tellCustomer(booking.customerId, bookingId, 'partner_on_the_way', `Your ${who} is on the way`, `Open the booking to see where your ${who} is.`);
    const withPlaces = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { address: true, partner: { select: { currentLat: true, currentLng: true } } } });
    const eta = withPlaces ? await this.wpJobs.etaMins(withPlaces).catch(() => null) : null;
    await this.wpJobs.jobChanged(bookingId, { transition: true, ...(eta != null ? { etaMins: eta } : {}) });
    return updated;
  }

  async markArrived(bookingId: string, partnerId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, partnerId, status: 'partner_on_the_way' },
    });
    if (!booking) throw new NotFoundException('Job not on the way');

    const updated = await this.advanceOnce(bookingId, partnerId, ['partner_on_the_way'], { status: 'arrived' }, { status: 'arrived', note: 'Partner has arrived' });

    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId, status: 'arrived', partnerId, updatedAt: updated.updatedAt.toISOString(),
    });
    const who = booking.type === 'walking' ? 'walker' : 'groomer';
    await this.tellCustomer(booking.customerId, bookingId, 'arrived', `Your ${who} has arrived`, `Open the booking and share the start code to begin.`);
    await this.wpJobs.jobChanged(bookingId, { transition: true, etaMins: 0 });
    return updated;
  }

  async verifyStartOtp(bookingId: string, partnerId: string, otp: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, partnerId, status: 'arrived' },
    });
    if (!booking) throw new NotFoundException('Job not awaiting start');
    // Photo first, code second: proves the pet's condition on arrival before any work starts.
    if (booking.beforePhotos.length === 0) {
      throw new ConflictException({ code: 'BEFORE_PHOTO_REQUIRED', message: "Take a photo of the pet before starting the session" });
    }
    this.checkCode(bookingId, booking.startOtp, otp);

    // Generated now rather than at assignment, since it must stay secret
    // from the customer until the session actually starts — the walking
    // screens additionally hold their own display back until the planned
    // duration elapses (see WalkingBookingStatus handling client-side).
    const endOtp = generateOtp();
    const sessionStartedAt = new Date();

    const updated = await this.advanceOnce(bookingId, partnerId, ['arrived'], { status: 'in_progress', startOtp: null, endOtp, sessionStartedAt }, { status: 'in_progress', note: 'Started with the start code' });

    // Walking sessions track a live GPS trail via WalkSession/WalkLocationPoint;
    // start one here so `partner:location_updated` events have somewhere to
    // land without coupling PartnersModule to WalkingModule.
    if (booking.type === 'walking') {
      await this.prisma.walkSession.create({
        data: { bookingId, partnerId, startedAt: sessionStartedAt },
      });
    }

    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId,
      status: 'in_progress',
      partnerId,
      endOtp,
      sessionStartedAt: sessionStartedAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
    if (booking.type === 'walking') await this.tellCustomer(booking.customerId, bookingId, 'in_progress', 'Walk started', `${booking.petName}'s walk has started. Open the booking to follow it.`);
    else await this.tellCustomer(booking.customerId, bookingId, 'in_progress', 'Grooming started', `The end code is in the booking. Share it with your groomer once ${booking.petName}'s groom is done.`);
    await this.wpJobs.jobChanged(bookingId, { transition: true });
    return updated;
  }

  // COD-style: for a booking the customer has not paid online, the partner confirms they received the
  // money (cash or UPI, for the full amount) before the job can be completed. That confirmation is what
  // makes the company's commission due (see CommissionService.settle).
  async collectPayment(bookingId: string, partnerId: string, method: unknown) {
    if (method !== 'cash' && method !== 'upi') throw new BadRequestException('method must be "cash" or "upi"');
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId, status: 'in_progress' } });
    if (!booking) throw new NotFoundException('Active job not found');
    if (booking.paymentStatus === 'paid' && !booking.collectedAt) {
      throw new ConflictException({ code: 'ALREADY_PAID_ONLINE', message: 'The customer already paid online. Nothing to collect.' });
    }
    // Only the first confirmation counts; a double tap is a no-op.
    const res = await this.prisma.booking.updateMany({
      where: { id: bookingId, partnerId, collectedAt: null, paymentStatus: { not: 'paid' } },
      data: { collectedAt: new Date(), collectedMethod: method, collectedAmount: booking.total, paymentStatus: 'paid' },
    });
    const updated = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (res.count > 0) {
      this.realtime.emitToBooking(bookingId, 'booking:payment_collected', {
        bookingId, amount: Number(updated.total), method, collectedAt: updated.collectedAt!.toISOString(),
      });
      await this.notificationsService.sendPush(booking.customerId, {
        title: 'Payment received',
        body: `Your partner marked ₹${Number(updated.total)} as received (${method === 'cash' ? 'cash' : 'UPI'}). Thank you!`,
        data: { type: 'booking:payment_collected', bookingId },
      }).catch(() => {});
    }
    return { collected: true, amount: Number(updated.total), method: updated.collectedMethod };
  }

  async completeJob(bookingId: string, partnerId: string, data: {
    otp: string; checklistItems: string[]; afterPhotos: string[];
  }) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, partnerId, status: 'in_progress' },
    });
    if (!booking) throw new NotFoundException('Active job not found');
    this.checkCode(bookingId, booking.endOtp, data.otp);
    // Unpaid (pay-after-service) jobs cannot be closed until the partner has confirmed the payment.
    if (booking.paymentStatus !== 'paid') {
      throw new ConflictException({
        code: 'PAYMENT_NOT_COLLECTED',
        message: `Collect ₹${Number(booking.total)} from the customer and mark it received before completing the job`,
        amount: Number(booking.total),
      });
    }
    if (!Array.isArray(data.afterPhotos) || data.afterPhotos.length === 0) {
      throw new BadRequestException('At least one after-photo is required to complete the job');
    }
    if (data.afterPhotos.length > MAX_JOB_PHOTOS || !data.afterPhotos.every(isStoredPhotoUrl)) {
      throw new BadRequestException('After-photos must be uploaded before completing the job');
    }

    const updated = await this.advanceOnce(bookingId, partnerId, ['in_progress'], {
      status: 'completed',
      completedAt: new Date(),
      endOtp: null,
      afterPhotos: data.afterPhotos,
      checklistCompleted: data.checklistItems,
    }, { status: 'completed', note: 'Job completed' });

    // Post the finished job to the money books (commission owed, or online payout). Idempotent; a failure
    // here is retried by CommissionService.reconcile and must not fail the completion itself.
    await this.commission.settle(bookingId).catch((e) => this.logger.error(`settle failed for ${bookingId}: ${e.message}`));

    if (booking.type === 'walking') {
      const session = await this.prisma.walkSession.findFirst({
        where: { bookingId, partnerId, endedAt: null },
      });
      if (session) {
        const endedAt = new Date();
        const durationSeconds = Math.floor((endedAt.getTime() - session.startedAt!.getTime()) / 1000);
        await this.prisma.walkSession.update({
          where: { id: session.id },
          data: { endedAt, durationSeconds, photos: data.afterPhotos },
        });
      }
      await this.notificationsService.sendPush(booking.customerId, {
        title: 'Walk complete',
        body: `${booking.petName}'s walk is done. Open it to see the photos and rate your walker.`,
        data: { bookingId, type: 'walk:completed' },
      }).catch(() => {});
    } else {
      await this.tellCustomer(booking.customerId, bookingId, 'completed', 'Grooming complete', `${booking.petName}'s groom is done. Open the booking to rate your groomer.`);
    }

    this.realtime.emitToBooking(bookingId, 'booking:status_changed', {
      bookingId, status: 'completed', partnerId, updatedAt: updated.updatedAt.toISOString(),
    });
    // Website record: Completed with the payment mode (points, completion WhatsApp, reports).
    if (booking.wpRef) {
      if (booking.staffFlag) await this.prisma.booking.update({ where: { id: bookingId }, data: { staffFlag: null, staffFlagNote: null, staffFlagAt: null } });
      await this.wpJobs.completed(bookingId);
    }
    if (booking.type === 'walking') await this.wpBookings.walkChanged(bookingId, 'Completed');
    return updated;
  }

  // ── Problems on a job (P1, flows 4.4) ────────────────────────────────────────

  /** How many times this partner gave a job back in the "often" window, before now. */
  private async recentWithdrawals(partnerId: string) {
    const since = new Date(Date.now() - appRules().partnerOftenDays * 86_400_000);
    return this.prisma.partnerWithdrawal.count({ where: { partnerId, createdAt: { gte: since } } });
  }

  /**
   * What the partner may do about a problem right now, with the penalty each reason would carry (5.1 to 5.3), and the
   * three steps to finish at the door before "customer not available" (4.2).
   */
  async problemInfo(bookingId: string, partnerId: string) {
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId } });
    if (!b) throw new NotFoundException('Job not found');
    const r = appRules();
    const recent = await this.recentWithdrawals(partnerId);
    const now = new Date();
    const options = PARTNER_WITHDRAW_REASONS.map((x) => {
      const d = partnerWithdraw({ scheduledAt: b.scheduledAt, now, reason: x.code, recentWithdrawals: recent }, r);
      return { code: x.code, label: x.label, penalty: d.penalty, why: d.reason };
    });
    const how = partnerWithdraw({ scheduledAt: b.scheduledAt, now, reason: 'other', recentWithdrawals: recent }, r).how;
    const arrived = b.status === 'arrived'
      ? await this.prisma.bookingStatusHistory.findFirst({ where: { bookingId, status: 'arrived', note: 'Partner has arrived' }, orderBy: { changedAt: 'desc' } })
      : null;
    const waited = arrived ? (now.getTime() - arrived.changedAt.getTime()) / 60_000 : 0;
    const wait = NO_SHOW_WAIT_MINUTES();
    const timerDone = !!arrived && waited >= wait;
    return {
      release: { how, hoursLeft: b.scheduledAt ? round2((b.scheduledAt.getTime() - now.getTime()) / 3_600_000) : null, withdrawHours: r.partnerWithdrawHours, penalty: r.partnerPenalty, customerChooses: this.customerChosePartner(b, partnerId), options },
      door: {
        waitMins: wait, minutesLeft: arrived ? Math.max(0, Math.ceil(wait - waited)) : wait,
        calledCustomer: !!b.doorCalledAt, photo: !!b.noShowPhoto, calledTeam: !!b.doorTeamCalledAt, timerDone,
        // The photo is checked off when the report is sent, so only the call steps and the timer decide readiness here.
        readyForPhoto: timerDone && !!b.doorCalledAt && !!b.doorTeamCalledAt,
      },
      stopReasons: PARTNER_STOP_REASONS,
    };
  }

  /** "Release job": the partner cannot do it after all. Up to the withdraw window in the app; later through the team. */
  async releaseJob(bookingId: string, partnerId: string, reason: unknown, noteIn?: unknown) {
    const text = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
    if (text.length < 3) throw new BadRequestException('Tell us why you cannot do this job');
    const known = PARTNER_WITHDRAW_REASONS.find((x) => x.code === text);
    // A reason that is not one of the listed codes is an older app's free text: treat it as "something else".
    const code = known ? known.code : 'other';
    const note = (typeof noteIn === 'string' && noteIn.trim() ? noteIn.trim() : known ? '' : text).slice(0, 200);
    if (code === 'other' && note.length < 3) throw new BadRequestException('Tell us a little more about why');
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId, status: { in: ['assigned', 'accepted', 'partner_on_the_way'] } } });
    if (!b) throw new NotFoundException('You can release a job only before you arrive');

    const now = new Date();
    const d = partnerWithdraw({ scheduledAt: b.scheduledAt, now, reason: code, recentWithdrawals: await this.recentWithdrawals(partnerId) });
    if (d.how === 'call_team') {
      throw new ConflictException({
        code: 'CALL_TEAM',
        message: `This job starts in less than ${appRules().partnerWithdrawHours} hours. Please call the team to give it back.`,
      });
    }
    const label = known?.label ?? 'Something else';
    const whyText = `${label}${note ? ': ' + note : ''}`;
    const me = await this.prisma.partnerProfile.findUnique({ where: { userId: partnerId }, include: { user: { include: { profile: true } } } });
    if (!me) throw new NotFoundException('Partner not found');
    const name = me.user?.profile ? `${me.user.profile.firstName} ${me.user.profile.lastName}`.trim() : 'Partner';
    // The customer decides first (5.4) only when they CHOSE this partner: the job is held for up to 30 minutes, or half the time left.
    // Anyone who used "find instantly" never picked a person, so the job goes straight back to every partner and the customer
    // gets one short message (the same idea as a ride app). Website customers cannot answer in the app: the desk phones them.
    const appGrooming = b.type === 'grooming' && b.wpSource === 'App';
    const chosen = this.customerChosePartner(b, partnerId);
    const holdMins = b.scheduledAt ? Math.max(5, Math.min(30, Math.floor((b.scheduledAt.getTime() - now.getTime()) / 120_000))) : 30;
    const hold = appGrooming && chosen ? new Date(now.getTime() + holdMins * 60_000) : undefined;
    // A walker giving a walk back: the customer is told too (nothing to choose; the walk goes straight back to the other walkers).
    const ok = await this.wpJobs.unassign(bookingId, partnerId, 'released', `${name}: ${whyText}`, partnerId, hold ? { holdForCustomer: hold } : { informCustomer: appGrooming || b.type === 'walking' });
    if (!ok) throw new ConflictException('This job changed a moment ago. Refresh and try again.');
    await this.prisma.partnerProfile.update({ where: { userId: partnerId }, data: { releaseCount: { increment: 1 } } });
    await this.recordWithdrawal(partnerId, bookingId, code, note, b.scheduledAt, d.penalty, 'in_app', now);
    return { released: true, customerChooses: !!hold, penalty: d.penalty, penaltyReason: d.penalty ? d.reason : null };
  }

  /** A groomer phoned the team to give a job back and the desk took them off it: written down like a withdrawal made in the app. */
  async recordTeamWithdrawal(bookingId: string, partnerId: string, by: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { scheduledAt: true } });
    const now = new Date();
    const d = partnerWithdraw({ scheduledAt: b?.scheduledAt ?? null, now, reason: 'other', recentWithdrawals: await this.recentWithdrawals(partnerId) });
    await this.prisma.partnerProfile.update({ where: { userId: partnerId }, data: { releaseCount: { increment: 1 } } });
    await this.recordWithdrawal(partnerId, bookingId, 'called_team', `Gave the job back by phone; taken off by ${by}`.slice(0, 200), b?.scheduledAt ?? null, d.penalty, 'by_team', now);
    return d;
  }

  /** True when the customer picked this exact partner at booking (the choice survives the partner accepting). */
  private customerChosePartner(b: { assignmentMode: string; requestedPartnerId: string | null; type: string; wpSource: string | null }, partnerId: string) {
    return b.type === 'grooming' && b.wpSource === 'App' && b.assignmentMode === 'specific' && b.requestedPartnerId === partnerId;
  }

  /** Writes the withdrawal, and its penalty on the partner's account (it raises what they owe, so the apps' dues show it). */
  async recordWithdrawal(partnerId: string, bookingId: string, reason: string, note: string, scheduledAt: Date | null, penalty: number, how: 'in_app' | 'by_team', now = new Date()) {
    await this.prisma.partnerWithdrawal.create({
      data: {
        partnerId, bookingId, reason, note: note || null, penalty, how,
        hoursBefore: scheduledAt ? round2((scheduledAt.getTime() - now.getTime()) / 3_600_000) : null,
      },
    });
    if (penalty > 0) {
      await this.prisma.partnerLedgerEntry.create({
        data: { partnerId, bookingId: null, type: 'penalty', amount: penalty, note: `Gave a job back: ${reason}${how === 'by_team' ? ' (through the team)' : ''}`.slice(0, 300), createdBy: partnerId },
      });
    }
  }

  /** The partner confirms the new time after a reschedule (otherwise the job is offered again after 2 hours). */
  async confirmNewTime(bookingId: string, partnerId: string) {
    const res = await this.prisma.booking.updateMany({ where: { id: bookingId, partnerId, reconfirmBy: { not: null } }, data: { reconfirmBy: null } });
    if (!res.count) throw new NotFoundException('Nothing to confirm for this job');
    await this.prisma.bookingStatusHistory.create({ data: { bookingId, status: 'assigned', changedBy: partnerId, note: 'Partner confirmed the new time' } });
    await this.wpJobs.jobChanged(bookingId);
    return { confirmed: true };
  }

  /**
   * The door steps (4.2): "called" = the partner rang the customer from the app, "team" = they rang the team. The server
   * only records that the partner tapped Call, since the phone call itself happens outside the app.
   */
  async doorStep(bookingId: string, partnerId: string, step: unknown) {
    if (step !== 'called_customer' && step !== 'called_team') throw new BadRequestException('Unknown step');
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId, status: 'arrived' } });
    if (!b) throw new NotFoundException('Mark yourself arrived first');
    const data = step === 'called_customer' ? { doorCalledAt: b.doorCalledAt ?? new Date() } : { doorTeamCalledAt: b.doorTeamCalledAt ?? new Date() };
    await this.prisma.booking.update({ where: { id: bookingId }, data });
    return { ok: true };
  }

  /**
   * "Customer not available": after waiting at the door and finishing the three steps (call the customer, a photo, call
   * the team). The visit then ends by the policy: online payments are refunded 50% (the team approves it) and the partner
   * gets the visit pay; pay-after customers get a visit fee on their next booking.
   */
  async customerNotAvailable(bookingId: string, partnerId: string, photoUrl: unknown) {
    if (!isStoredPhotoUrl(photoUrl)) throw new BadRequestException('Take a photo at the door first');
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId, status: 'arrived' } });
    if (!b) throw new NotFoundException('Mark yourself arrived first');
    // The arrival itself, not any later note written while the status is still "arrived" (a desk price change, a
    // website sync): those must not restart the wait.
    const arrived = await this.prisma.bookingStatusHistory.findFirst({ where: { bookingId, status: 'arrived', note: 'Partner has arrived' }, orderBy: { changedAt: 'desc' } });
    const waited = arrived ? (Date.now() - arrived.changedAt.getTime()) / 60_000 : 0;
    if (waited < NO_SHOW_WAIT_MINUTES()) {
      throw new ConflictException({ code: 'WAIT_LONGER', message: `Please wait ${Math.ceil(NO_SHOW_WAIT_MINUTES() - waited)} more minutes and try calling the customer.`, minutesLeft: Math.ceil(NO_SHOW_WAIT_MINUTES() - waited) });
    }
    const missing = [!b.doorCalledAt ? 'call the customer' : null, !b.doorTeamCalledAt ? 'call the team' : null].filter(Boolean) as string[];
    if (missing.length) {
      throw new ConflictException({ code: 'STEPS_MISSING', message: `Before reporting, please ${missing.join(' and ')}.`, missing });
    }
    await this.prisma.booking.update({ where: { id: bookingId }, data: { noShowPhoto: photoUrl } });
    await this.prisma.bookingStatusHistory.create({ data: { bookingId, status: 'arrived', changedBy: partnerId, note: 'Customer not available' } });

    const paid = b.paymentStatus === 'paid' ? Number(b.total) : 0;
    const mode = b.type === 'walking' || b.paymentMethod === 'cash_after_service' ? 'after' : 'online';
    const decision = customerUnavailable({ service: b.type as 'grooming' | 'walking', mode, paid });
    const note = `Customer not available after ${Math.round(waited)} minutes. ${decision.reason}`;
    await this.bookingsService.cancelWithDecision(b, partnerId, 'partner', note, decision, 'unavailable', { by: 'Partner (app)', tellPartner: false });
    this.realtime.emitToRole('staff', 'booking:flag', { bookingId, flag: 'customer_not_available', note });
    await this.notificationsService.sendPush(b.customerId, {
      title: 'We could not reach you',
      body: `Your partner waited ${Math.round(waited)} minutes for ${b.petName}, so the visit has ended. ${decision.refund > 0 ? `${decision.refund === paid ? 'Everything' : 'Part'} will be refunded after our team approves it.` : decision.fee > 0 ? `A ₹${decision.fee} visit fee is added to your next booking.` : ''}`.trim(),
      data: { type: 'booking:no_show', bookingId },
    }).catch(() => {});
    return { reported: true, fee: decision.fee, refund: decision.refund, partnerPay: decision.partnerPay };
  }

  /**
   * "Stop job" (4.4 to 4.6). An unsafe or unwell pet ends the job with no charge and a full refund, and no penalty for the
   * partner. If the customer asked to stop, the desk enters the value of the work done and closes it (see closeStoppedJob).
   */
  async stopJob(bookingId: string, partnerId: string, reason: unknown, noteIn?: unknown) {
    const text = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
    if (text.length < 3) throw new BadRequestException('Tell us why the job has to stop');
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, partnerId, status: { in: ['arrived', 'in_progress'] } } });
    if (!b) throw new NotFoundException('Active job not found');
    const kind = PARTNER_STOP_REASONS.find((x) => x.code === text)?.code as StopKind | undefined;
    const note = (typeof noteIn === 'string' ? noteIn.trim().slice(0, 200) : '');
    const label = PARTNER_STOP_REASONS.find((x) => x.code === kind)?.label ?? text;
    await this.prisma.bookingStatusHistory.create({ data: { bookingId, status: b.status, changedBy: partnerId, note: `Stopped: ${label}${note ? ' (' + note + ')' : ''}` } });
    if (!kind || kind === 'customer_request') {
      // The desk decides how much work was done and closes the job.
      await this.prisma.booking.update({ where: { id: bookingId }, data: { stopKind: kind ?? null } });
      await this.wpJobs.flag(bookingId, 'stopped', `${label}${note ? ': ' + note : ''}`);
      return { reported: true, closed: false };
    }
    const paid = b.paymentStatus === 'paid' ? Number(b.total) : 0;
    const mode = b.type === 'walking' || b.paymentMethod === 'cash_after_service' ? 'after' : 'online';
    const decision = serviceStopped({ kind, mode, paid, total: Number(b.total) });
    await this.prisma.booking.update({ where: { id: bookingId }, data: { stopKind: kind } });
    await this.bookingsService.cancelWithDecision(b, partnerId, 'partner', `Service stopped: ${label}${note ? ' (' + note + ')' : ''}. ${decision.reason}`, decision, 'stopped', { by: 'Partner (app)', tellPartner: false });
    this.realtime.emitToRole('staff', 'booking:flag', { bookingId, flag: 'stopped', note: label });
    await this.notificationsService.sendPush(b.customerId, {
      title: 'The service was stopped',
      body: `${label}. You will not be charged${paid > 0 ? ', and your payment will be refunded after our team approves it' : ''}.`,
      data: { type: 'booking:stopped', bookingId },
    }).catch(() => {});
    return { reported: true, closed: true, refund: decision.refund };
  }

  /** The desk closes a job the customer asked to stop, with the value of the work done (C7). */
  async closeStoppedJob(bookingId: string, workDone: number, by: { id: string; name: string }) {
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, status: { in: ['arrived', 'in_progress'] } } });
    if (!b) throw new NotFoundException('This job is not waiting to be closed');
    if (!Number.isFinite(workDone) || workDone < 0) throw new BadRequestException('Enter the value of the work done (0 or more)');
    const paid = b.paymentStatus === 'paid' ? Number(b.total) : 0;
    const mode = b.type === 'walking' || b.paymentMethod === 'cash_after_service' ? 'after' : 'online';
    const decision = serviceStopped({ kind: 'customer_request', mode, paid, total: Number(b.total), workDone });
    const note = `Stopped at the customer's request. Work completed ₹${decision.fee} (entered by ${by.name}). ${decision.reason}`;
    await this.bookingsService.cancelWithDecision(b, b.customerId, 'staff', note, decision, 'stopped', { by: by.name, tellPartner: true, partnerNote: 'the customer asked to stop' });
    await this.notificationsService.sendPush(b.customerId, {
      title: 'The service was stopped',
      body: decision.fee > 0 ? `You pay ₹${decision.fee} for the work done${decision.refund > 0 ? `; ₹${decision.refund} will be refunded after our team approves it` : ''}.` : 'You will not be charged.',
      data: { type: 'booking:stopped', bookingId },
    }).catch(() => {});
    return { closed: true, charged: decision.fee, refund: decision.refund };
  }

  async getEarnings(partnerId: string) {
    return this.commission.getEarnings(partnerId);
  }

  async getEarningsWeek(partnerId: string, offset: number, type?: string) {
    return this.commission.getEarningsWeek(partnerId, offset, type);
  }

  async getEarningsJobs(partnerId: string, q: { type?: string; month?: string; page?: number; pageSize?: number }) {
    return this.commission.getEarningsJobs(partnerId, q);
  }

  async getAvailability(partnerId: string) {
    return this.prisma.partnerAvailability.findMany({
      where: { partnerId },
      orderBy: { day: 'asc' },
    });
  }

  /** Checked in full before anything is touched, and saved in one step: a bad request must never wipe the saved hours. */
  async upsertAvailability(partnerId: string, availability: unknown) {
    const rows = workingHours(availability);
    if (!rows) throw new BadRequestException('Please check your working hours: each day needs a start and a later end time');
    const [, saved] = await this.prisma.$transaction([
      this.prisma.partnerAvailability.deleteMany({ where: { partnerId } }),
      this.prisma.partnerAvailability.createMany({ data: rows.map((r) => ({ partnerId, ...r })) }),
    ]);
    return rows.length ? saved : [];
  }

  async getDocuments(partnerId: string) {
    return this.prisma.partnerDocument.findMany({
      where: { partnerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private ownDocument(u: unknown): string {
    if (!isOwnUpload(u)) throw new BadRequestException('Upload the file first, then add it');
    return u;
  }

  async uploadDocument(partnerId: string, docType: string, fileUrl: string) {
    return this.prisma.partnerDocument.create({
      data: { partnerId, docType, fileUrl: this.ownDocument(fileUrl) },
    });
  }

  async getReviews(partnerId: string) {
    const reviews = await this.prisma.review.findMany({
      where: { revieweeId: partnerId, revieweeType: 'partner' },
      include: { reviewer: { include: { profile: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const avg = reviews.length > 0
      ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
      : 0;

    return {
      reviews: reviews.map((r) => ({
        id: r.id,
        reviewerName: r.reviewerName,
        rating: r.rating,
        comment: r.comment,
        tip: r.tip ? Number(r.tip) : null,
        createdAt: r.createdAt,
      })),
      avg: Math.round(avg * 10) / 10,
      count: reviews.length,
    };
  }

  async listAll(filters: { status?: string; employmentType?: string; page?: number; pageSize?: number } = {}) {
    const { status, employmentType, page = 1, pageSize = 20 } = filters;
    const skip = (page - 1) * pageSize;
    if (employmentType && !['team', 'freelancer', 'unset'].includes(employmentType)) {
      throw new BadRequestException('employmentType must be team, freelancer or unset');
    }
    const where: Prisma.PartnerProfileWhereInput = {
      ...(status ? { status: status as PartnerStatus } : {}),
      ...(employmentType ? { employmentType: employmentType === 'unset' ? null : (employmentType as PartnerEmploymentType) } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.partnerProfile.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          user: { include: { profile: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.partnerProfile.count({ where }),
    ]);

    // Never expose the Aadhaar hash or any legacy plaintext number; only the last 4 digits leave the server.
    const safeData = data.map((p) => {
      const { passwordHash, ...user } = p.user;
      const { aadhaarRefHash: _h, aadhaarNumber: _n, aadhaarEnc: _e, aadhaarNumHash: _nh, aadhaarFrontFile: _ff, aadhaarBackFile: _bf, ...safe } = p;
      return { ...safe, user };
    });

    return { data: safeData, total, page, pageSize };
  }

  // ─── Tool photos and videos ───────────────────────────────────────────────────

  private toolCounts(items: { kind: string }[]) {
    return { photos: items.filter((i) => i.kind === 'image').length, videos: items.filter((i) => i.kind === 'video').length };
  }

  /** Groomers must show their tools; walkers do not use any. */
  private async needsTools(partnerId: string): Promise<boolean> {
    const p = await this.prisma.partnerProfile.findUnique({ where: { userId: partnerId }, select: { modes: true } });
    if (!p) throw new NotFoundException('Partner not found');
    return (p.modes as string[]).includes('grooming');
  }

  async listTools(partnerId: string) {
    const items = await this.prisma.partnerToolMedia.findMany({ where: { partnerId }, orderBy: { createdAt: 'asc' } });
    const counts = this.toolCounts(items);
    const required = await this.needsTools(partnerId);
    return {
      items,
      counts,
      rules: TOOL_MEDIA_RULES,
      required,
      complete: !required || counts.photos >= TOOL_MEDIA_RULES.minPhotos,
    };
  }

  /**
   * Attaches an uploaded file to the partner's tools. The file must be one this partner uploaded through
   * /files/upload for this purpose (checked against the upload record), so nobody can point at another
   * user's file or at an arbitrary URL. Image and video counts are capped.
   */
  async addTool(partnerId: string, url: unknown) {
    if (!isStoredPhotoUrl(url)) throw new BadRequestException('Upload the file first, then add it');
    const file = await this.prisma.uploadedFile.findFirst({ where: { url, uploadedBy: partnerId, entity: 'partner_tool' } });
    if (!file) throw new BadRequestException('That file was not uploaded from your account for this purpose');
    const kind = file.mimeType.startsWith('video/') ? 'video' : file.mimeType.startsWith('image/') ? 'image' : null;
    if (!kind) throw new BadRequestException('Only photos and videos can be added');

    const existing = await this.prisma.partnerToolMedia.findMany({ where: { partnerId }, select: { kind: true, url: true } });
    if (existing.some((e) => e.url === url)) throw new ConflictException('That file is already added');
    const counts = this.toolCounts(existing);
    if (kind === 'image' && counts.photos >= TOOL_MEDIA_RULES.maxPhotos) throw new ConflictException(`You can add up to ${TOOL_MEDIA_RULES.maxPhotos} photos`);
    if (kind === 'video' && counts.videos >= TOOL_MEDIA_RULES.maxVideos) throw new ConflictException(`You can add up to ${TOOL_MEDIA_RULES.maxVideos} videos`);

    return this.prisma.partnerToolMedia.create({
      data: { partnerId, url, kind, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
    });
  }

  async removeTool(partnerId: string, mediaId: string) {
    const row = await this.prisma.partnerToolMedia.findFirst({ where: { id: mediaId, partnerId } });
    if (!row) throw new NotFoundException('Not found');
    await this.prisma.partnerToolMedia.delete({ where: { id: mediaId } });
  }

  /** Approval puts the partner either on the company's own team or down as a freelancer; staff must choose. */
  async approve(partnerId: string, adminId: string, employmentType: unknown) {
    const type = parseEmploymentType(employmentType);
    // A groomer is not approved until staff can see photos of their tools.
    const tools = await this.listTools(partnerId);
    if (!tools.complete) {
      throw new UnprocessableEntityException({
        code: 'TOOLS_REQUIRED',
        message: `This groomer has not uploaded enough photos of their tools yet (${tools.counts.photos} of ${TOOL_MEDIA_RULES.minPhotos} required).`,
      });
    }
    return this.prisma.partnerProfile.update({
      where: { userId: partnerId },
      data: { status: 'approved', approvedBy: adminId, approvedAt: new Date(), employmentType: type },
    });
  }

  /** Moves a partner between "My team" and "Freelancers". */
  async setEmploymentType(partnerId: string, employmentType: unknown) {
    const type = parseEmploymentType(employmentType);
    const exists = await this.prisma.partnerProfile.findUnique({ where: { userId: partnerId }, select: { id: true } });
    if (!exists) throw new NotFoundException('Partner not found');
    return this.prisma.partnerProfile.update({ where: { userId: partnerId }, data: { employmentType: type }, select: { userId: true, employmentType: true } });
  }

  async suspend(partnerId: string, reason: string) {
    return this.prisma.partnerProfile.update({
      where: { userId: partnerId },
      data: { status: 'suspended', suspendReason: reason },
    });
  }

  private haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371;
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private deg2rad(deg: number): number {
    return deg * (Math.PI / 180);
  }
}
