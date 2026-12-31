import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable, Logger, BadRequestException, ForbiddenException, NotFoundException, ConflictException } from '@nestjs/common';
import { createPaymentProvider, type PaymentProvider } from './payment-provider.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownPartnerId, realPartnersOnly } from '../auth/review-accounts.js';
import { MapsLocationService } from '../maps-location/maps-location.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { isLocationFilteringEnabled } from '../common/feature-flags.js';
import { DispatchService } from '../bookings/dispatch.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WpBookingsService } from '../wp/wp-bookings.service.js';
import { WpJobsService } from '../wp/wp-jobs.service.js';
import { WpStoreService } from '../wp/wp-store.service.js';
import { escalationDeadline } from '../wp/wp-link.js';
import { expectedPayout } from '../commission/money.js';
import { loadCommissionPcts } from '../commission/queries.js';
import { BUSINESS_CONFIG } from '../common/config.js';
import { bookingCities, websiteCityName } from '../common/city.js';
import { splitByDuty } from '../partners/working-hours.js';
import { busyPartners, gapMinutesFor, spanOf } from '../bookings/partner-schedule.js';

export type { PaymentProvider };

/** Both are real Razorpay payment ids, and not the same one. */
const isOtherPayment = (kept: string | null | undefined, came: string | null | undefined) =>
  !!kept?.startsWith('pay_') && !!came?.startsWith('pay_') && kept !== came;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private provider: PaymentProvider;

  constructor(
    private prisma: PrismaService,
    private mapsService: MapsLocationService,
    private realtime: RealtimeGateway,
    private dispatch: DispatchService,
    private notifications: NotificationsService,
    private wpBookings: WpBookingsService,
    private wpJobs: WpJobsService,
    private wpStore: WpStoreService
  ) {
    this.provider = createPaymentProvider();
  }

  /** Public key the client needs to open the provider's checkout (null for the mock). */
  get publicKey() {
    return this.provider.publicKey;
  }

  // Used by other modules that take money (commission dues) so there is one provider instance.
  createProviderOrder(amountInr: number, referenceId: string) {
    return this.provider.createOrder(amountInr, 'INR', referenceId);
  }

  verifyProviderPayment(paymentId: string, orderId: string, signature: string) {
    return this.provider.verifyPayment(paymentId, orderId, signature);
  }

  // The amount always comes from the server-side booking / order, never from the client.
  async createPaymentOrder(bookingId: string | null, orderId: string | null, userId: string) {
    if (!bookingId === !orderId) throw new BadRequestException('Provide either bookingId or orderId');
    let amount: number;
    if (bookingId) {
      const b = await this.prisma.booking.findUnique({ where: { id: bookingId } });
      if (!b || b.customerId !== userId) throw new NotFoundException('Booking not found');
      if (b.paymentMethod === 'cash_after_service') {
        throw new BadRequestException('This booking is pay-after-service; no online payment is needed');
      }
      if (b.paymentStatus === 'paid' || b.status !== 'pending_payment') {
        throw new ConflictException('This booking is not awaiting payment');
      }
      amount = Number(b.total);
    } else {
      const o = await this.prisma.storeOrder.findUnique({ where: { id: orderId! } });
      if (!o || o.userId !== userId) throw new NotFoundException('Order not found');
      if (o.paymentStatus === 'paid') throw new ConflictException('This order is already paid');
      if (o.paymentMethod === 'cod') throw new BadRequestException('This order is cash on delivery; nothing to pay now');
      if (o.status === 'cancelled' || o.status === 'refunded') throw new ConflictException('This order was cancelled. Please order again.');
      amount = Number(o.total);
    }
    if (!(amount > 0)) throw new BadRequestException('Nothing to pay');

    const { orderId: providerOrderId } = await this.provider.createOrder(amount, 'INR', bookingId ?? orderId!);
    const key = bookingId ? { bookingId } : { orderId: orderId! };
    const existing = await this.prisma.payment.findFirst({ where: key });
    if (existing && existing.status === 'paid') throw new ConflictException('Already paid');
    // A retry after an abandoned attempt reuses the pending payment row with a fresh provider order. The earlier orders
    // are kept: the customer may have paid one of them, and that money must still find this booking.
    const payment = existing
      ? await this.prisma.payment.update({ where: { id: existing.id }, data: { amount, status: 'pending', providerPaymentId: providerOrderId, providerOrderIds: { push: providerOrderId } } })
      : await this.prisma.payment.create({
          data: { ...key, userId, amount, currency: 'INR', method: 'pending', status: 'pending', providerPaymentId: providerOrderId, providerOrderIds: [providerOrderId] },
        });

    return { payment, providerOrderId, keyId: this.provider.publicKey, payer: await this.payerOf(userId) };
  }

  /** Who is paying, for the payment window: it then never asks for a number, or shows the one it saw last on this phone. */
  async payerOf(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, email: true, profile: { select: { firstName: true, lastName: true } } } });
    return { contact: u?.phone ?? '', email: u?.email ?? '', name: `${u?.profile?.firstName ?? ''} ${u?.profile?.lastName ?? ''}`.trim() };
  }

  async confirmPayment(user: { sub: string; role: string }, paymentId: string, method: string, providerPaymentId?: string, signature?: string) {
    const existing = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!existing || (existing.userId !== user.sub && !['staff', 'admin'].includes(user.role))) {
      throw new NotFoundException('Payment not found');
    }
    if (existing.status === 'paid') {
      // A second attempt that also went through: keep one, and put the other on the team's refund list.
      if (isOtherPayment(existing.providerPaymentId, providerPaymentId) && (await this.signedForAnyOrder(existing, providerPaymentId, signature))) {
        await this.returnPayment(existing, providerPaymentId!, Number(existing.amount), 'Paid twice');
      }
      return existing; // idempotent
    }
    if (!['upi', 'card', 'wallet'].includes(method)) throw new BadRequestException('Invalid payment method');

    const ok = await this.signedForAnyOrder(existing, providerPaymentId, signature);
    if (!ok) throw new BadRequestException('Payment could not be verified');

    return this.markPaid(paymentId, method, providerPaymentId ?? existing.providerPaymentId ?? undefined);
  }

  /** The signature covers the order it was paid on, which may be an earlier attempt than the latest. */
  private async signedForAnyOrder(p: { providerPaymentId: string | null; providerOrderIds: string[] }, payId?: string, signature?: string) {
    const orders = new Set([...[...p.providerOrderIds].reverse(), ...(p.providerPaymentId ? [p.providerPaymentId] : [])]);
    for (const orderId of orders) {
      if (await this.provider.verifyPayment(payId ?? '', orderId, signature ?? '')) return true;
    }
    return false;
  }

  /** Money we must not keep. Nothing is sent back until the team approves it on the Refunds page. */
  private async returnPayment(p: { id: string; bookingId: string | null; orderId: string | null; userId: string }, payId: string, amount: number, why: string) {
    try {
      await this.prisma.refundRequest.create({
        data: { customerId: p.userId, paymentId: p.id, providerPaymentId: payId, mode: 'online', amount, amountAsked: amount, reason: `${why}. Full refund of payment ${payId}.` },
      });
      this.logger.warn(`${why}: ${payId} (${p.bookingId ? 'booking ' + p.bookingId : 'order ' + p.orderId}) is waiting on the Refunds page`);
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e; // already on the list
    }
  }

  /**
   * The money has arrived (the app confirmed it with a valid signature, or Razorpay told us itself by webhook).
   * Only one caller flips pending -> paid, so the app and the webhook arriving together act once.
   */
  async markPaid(paymentId: string, method: string, providerPaymentId?: string) {
    const flipped = await this.prisma.payment.updateMany({
      where: { id: paymentId, status: { notIn: ['paid', 'refunded'] } },
      data: { status: 'paid', method, ...(providerPaymentId ? { providerPaymentId } : {}) },
    });
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (flipped.count === 0) return payment;

    // Paid on a checkout that was still open after the booking or order was cancelled: it stays cancelled.
    const dead = ['cancelled', 'refunded', 'expired'];
    const target = payment.bookingId
      ? await this.prisma.booking.findUnique({ where: { id: payment.bookingId }, select: { status: true } })
      : payment.orderId ? await this.prisma.storeOrder.findUnique({ where: { id: payment.orderId }, select: { status: true } }) : null;
    if (target && dead.includes(target.status)) {
      await this.returnPayment(payment, payment.providerPaymentId ?? paymentId, Number(payment.amount), `Paid after the ${payment.bookingId ? 'booking' : 'order'} was cancelled`);
      return payment;
    }

    if (payment.bookingId) {
      const booking = await this.prisma.booking.update({
        where: { id: payment.bookingId },
        data: { paymentStatus: 'paid', status: 'confirmed' },
      });
      // Website-linked: confirm the slot that was held while the customer paid. If the 20-minute hold ran out and
      // someone else took the time, the money goes back and the customer is asked to book again.
      if (booking.wpRef) {
        const r = await this.wpBookings.paidNow(booking.wpRef, booking.id, providerPaymentId ?? payment.providerPaymentId ?? 'app');
        if (r === 'slot_taken') {
          await this.slotLostAfterPayment(booking.id, payment.id, Number(payment.amount));
          return this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
        }
      }
      // Grooming is ready for a partner to claim the moment it is paid; walking has its own search step.
      if (booking.type === 'grooming') await this.dispatchGroomingBooking(booking.id);
    }
    if (payment.orderId) {
      await this.prisma.storeOrder.update({ where: { id: payment.orderId }, data: { paymentStatus: 'paid' } });
      // The order lives in WooCommerce: mark it paid there (Processing, stock taken), retried until it lands.
      await this.wpStore.paid(payment.orderId, providerPaymentId ?? payment.providerPaymentId ?? 'app');
    }
    return payment;
  }

  // Pay-after-service: nothing is charged now. The booking is confirmed and offered to partners; the
  // customer pays the partner directly once the service is done.
  async confirmPayAfterService(userId: string, bookingId: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!b || b.customerId !== userId) throw new NotFoundException('Booking not found');
    if (b.paymentMethod !== 'cash_after_service') throw new BadRequestException('This booking is not pay-after-service');
    const flipped = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: 'pending_payment' },
      data: { status: 'confirmed' },
    });
    if (flipped.count === 0) throw new ConflictException('This booking is already confirmed');
    await this.prisma.bookingStatusHistory.create({
      data: { bookingId, status: 'confirmed', changedBy: userId, note: 'Pay after service' },
    });
    if (b.type === 'grooming') await this.dispatchGroomingBooking(bookingId);
    return this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
  }

  private async slotLostAfterPayment(bookingId: string, paymentId: string, amount: number) {
    const b = await this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'cancelled', cancelledAt: new Date(), cancelReason: 'The time slot was taken while the payment was open', statusHistory: { create: { status: 'cancelled', changedBy: (await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).customerId, note: 'Slot lost after payment; refunded' } } },
    });
    try {
      await this.refund(paymentId, amount, 'Slot no longer available');
    } catch (e) {
      this.logger.error(`Refund after lost slot failed for ${bookingId}: ${(e as Error).message}`);
      await this.wpJobs.flag(bookingId, 'stopped', 'Paid but the slot was taken: refund by hand').catch(() => {});
    }
    await this.wpJobs.cancelled(bookingId, 'Slot taken while the customer was paying (refunded)', 'App');
    await this.notifications.sendPush(b.customerId, {
      title: 'Please pick another time',
      body: `Sorry, that time was booked while you were paying. Your ₹${amount} is being refunded. Please choose another slot.`,
      data: { type: 'booking:slot_lost', bookingId },
    }).catch(() => {});
  }

  private async dispatchGroomingBooking(bookingId: string) {
    const existing = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: 'needs_partner',
        // When the desk must be told if nobody has accepted (decision 2A).
        escalateAt: existing.scheduledAt ? escalationDeadline(new Date(), existing.scheduledAt) : null,
        escalatedAt: null,
        // changedBy is a UUID column with no "system" actor to attribute
        // this automatic transition to, so it's recorded against the
        // customer whose payment triggered it.
        statusHistory: { create: { status: 'needs_partner', changedBy: existing.customerId, note: existing.paymentMethod === 'cash_after_service' ? 'Sent to partners (pay after service)' : 'Payment confirmed' } },
      },
    });
    await this.announceGrooming(bookingId);
  }

  // Tells partners about a grooming booking that needs one. A booking reserved for a chosen partner is
  // announced to that partner only; everything else goes to eligible partners as before.
  async announceGrooming(bookingId: string) {
    const booking = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { address: true, package: { select: { durationMinutes: true } } } });
    if (booking.deskGroomer) return; // the desk already gave it to a groomer outside the app
    if (booking.assignmentMode === 'specific') {
      await this.dispatch.openRequestWindow(bookingId);
      await this.dispatch.notifyRequestedPartner(bookingId);
      return;
    }
    if (!booking.address) return;
    const cities = bookingCities(booking.address.city, await websiteCityName(this.prisma, booking.wpCityId));

    const payload = {
      bookingId: booking.id,
      type: 'grooming',
      petName: booking.petName,
      petBreed: booking.petBreed,
      scheduledAt: booking.scheduledAt ? booking.scheduledAt.toISOString() : null,
      addressLine: booking.addressLine,
    };
    const payAt = (pct: number) => Math.round(expectedPayout(booking, pct));

    if (!isLocationFilteringEnabled()) {
      // v1/dev bypass: skip nearby-partner matching entirely and
      // broadcast to every connected partner (the `role:partner` socket
      // room, joined by anyone toggled online) so testing works without
      // needing matching lat/lng between test accounts. Set
      // ENABLE_LOCATION_FILTERING=true (or leave it unset) for real
      // geofenced, per-partner targeting in production.
      this.realtime.emitToRole('partner', 'job:available', { ...payload, partnerPayout: payAt((await loadCommissionPcts(this.prisma, [])).standard) });
      // Push too, so phones ring even when the app is in the background: every online, approved groomer in the
      // booking's city (or with no city set, matching this no-filtering mode). Offline partners are not rung.
      const groomers = await this.prisma.partnerProfile.findMany({
        where: {
          ...realPartnersOnly(),
          status: 'approved',
          isOnline: true,
          modes: { has: 'grooming' },
          ...(cities.length ? { OR: [...cities.map((c) => ({ city: { equals: c, mode: 'insensitive' as const } })), { city: null }] } : {}),
        },
        select: { userId: true },
      });
      const { onDuty } = await splitByDuty(this.prisma, groomers.map((g) => g.userId), booking.scheduledAt);
      const busy = await this.busyFor(booking, [...onDuty]);
      await this.pushGroomingJob([...onDuty].filter((id) => !busy.has(id)), payload, payAt);
      return;
    }

    // City-based dispatch: every partner assigned to the booking's city
    // gets the job, not just the nearest few by distance — see
    // WalkingService.searchNearbyPartners for the walking equivalent.
    const cityPartners = await this.mapsService.findPartnersInCity(cities);
    const inCity = cityPartners.filter((p) => p.modes.includes('grooming'));

    // Working hours limit who is rung (push + popup), not who can see or claim the job: a partner who is off at the job's
    // time still finds it in Open jobs, and a job nobody is on duty for goes the usual "needs a partner" way to the desk.
    const { onDuty, skipped } = await splitByDuty(this.prisma, inCity.map((p) => p.id), booking.scheduledAt);
    if (skipped.length) this.logger.log(`grooming job ${bookingId}: ${skipped.length} partner(s) off duty at that time were not rung`);
    const busy = await this.busyFor(booking, [...onDuty]);
    const eligible = inCity.filter((p) => onDuty.has(p.id) && !busy.has(p.id));

    const pcts = await loadCommissionPcts(this.prisma, eligible.map((p) => p.id));
    for (const partner of eligible) {
      this.realtime.emitToUser(partner.id, 'job:available', { ...payload, partnerPayout: payAt(pcts.of(partner.id)) });
    }
    await this.pushGroomingJob(eligible.map((p) => p.id), payload, payAt);
  }

  /** Partners who could not accept this job, so they are not rung: a job too close to it, or it is their own booking. */
  private async busyFor(booking: { customerId: string } & Parameters<typeof spanOf>[0] & Parameters<typeof gapMinutesFor>[1], ids: string[]) {
    const busy = new Set(await busyPartners(this.prisma, ids, spanOf(booking), await gapMinutesFor(this.prisma, booking)));
    const own = await ownPartnerId(this.prisma, booking.customerId);
    if (own) busy.add(own);
    return busy;
  }

  /** Job ringtone push to each partner; one failure never stops the rest (sendPush itself never throws on delivery). */
  private async pushGroomingJob(partnerIds: string[], payload: { bookingId: string; petName: string; petBreed: string; scheduledAt: string | null; addressLine: string }, payAt: (pct: number) => number) {
    const pcts = await loadCommissionPcts(this.prisma, partnerIds);
    for (const id of new Set(partnerIds)) {
      try {
        await this.notifications.sendGroomingRequest(id, { ...payload, partnerPayout: payAt(pcts.of(id)) });
      } catch (err) {
        this.logger.warn(`grooming job push to ${id} failed: ${(err as Error).message}`);
      }
    }
  }

  // ── Razorpay webhook ──────────────────────────────────────────────────────────────────────────────────────────

  /** True when the webhook is switched on: a webhook secret is set. Without the secret no event can be trusted. */
  get webhookEnabled() {
    return !!process.env['RAZORPAY_WEBHOOK_SECRET'];
  }

  /** The signature Razorpay puts in X-Razorpay-Signature: HMAC-SHA256 of the exact bytes it sent, with the webhook secret. */
  verifyWebhookSignature(rawBody: string, signature: string) {
    const secret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    if (!secret || !signature) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /**
   * One Razorpay event. Safe to receive twice and in any order with the app's own confirm call.
   *   payment.captured / order.paid  mark the booking, order or partner dues paid even if the app was closed
   *   refund.processed / refund.failed  update our record of the refund
   * Everything else is acknowledged and ignored.
   */
  async handleWebhookEvent(ev: any): Promise<{ handled: string }> {
    const type = String(ev?.event ?? '');
    if (type === 'payment.captured' || type === 'order.paid') {
      const pay = ev?.payload?.payment?.entity;
      const orderId = String(pay?.order_id ?? ev?.payload?.order?.entity?.id ?? '');
      const providerPaymentId = String(pay?.id ?? '');
      if (!orderId || !providerPaymentId) return { handled: 'ignored' };
      // Any checkout opened for the booking counts, not only the latest one.
      const payment = await this.prisma.payment.findFirst({ where: { OR: [{ providerOrderIds: { has: orderId } }, { providerPaymentId: { in: [orderId, providerPaymentId] } }] } });
      if (payment) {
        if (payment.status === 'paid' || payment.status === 'refunded') {
          if (!isOtherPayment(payment.providerPaymentId, providerPaymentId)) return { handled: 'already_paid' };
          await this.returnPayment(payment, providerPaymentId, Number(pay?.amount) > 0 ? Number(pay.amount) / 100 : Number(payment.amount), 'Paid twice');
          return { handled: 'paid_twice' };
        }
        await this.markPaid(payment.id, String(pay?.method ?? 'upi'), providerPaymentId);
        return { handled: 'payment_paid' };
      }
      // A partner paying commission dues.
      const dues = await this.prisma.commissionPayment.findFirst({ where: { providerOrderId: orderId } });
      if (dues) {
        if (dues.status === 'paid') return { handled: 'already_paid' };
        const flipped = await this.prisma.commissionPayment.updateMany({ where: { id: dues.id, status: 'pending' }, data: { status: 'paid', paidAt: new Date(), providerPaymentId } });
        if (flipped.count) {
          await this.prisma.partnerLedgerEntry.create({ data: { partnerId: dues.partnerId, type: 'commission_paid', amount: -Number(dues.amount), note: 'Paid online', createdBy: dues.partnerId } });
        }
        return { handled: 'dues_paid' };
      }
      return { handled: 'unknown_order' };
    }
    if (type === 'refund.processed' || type === 'refund.failed') {
      const r = ev?.payload?.refund?.entity;
      const id = String(r?.id ?? '');
      if (!id) return { handled: 'ignored' };
      const status = type === 'refund.processed' ? 'processed' : 'failed';
      await this.prisma.refund.updateMany({ where: { providerRefundId: id }, data: { status } });
      if (status === 'failed') {
        // The money did not reach the customer: put the request back on the team's list.
        await this.prisma.refundRequest.updateMany({ where: { providerRefundId: id }, data: { status: 'failed', failureReason: 'Razorpay could not complete this refund. Try again or refund by hand.' } });
      }
      return { handled: `refund_${status}` };
    }
    return { handled: 'ignored' };
  }

  /** Send back one exact payment that is not the one we kept (the customer paid twice). */
  async refundExtra(providerPaymentId: string, amount: number) {
    const { refundId } = await this.provider.initiateRefund(providerPaymentId, amount);
    return { providerRefundId: refundId };
  }

  async refund(paymentId: string, amount: number, reason: string) {
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== 'paid' && payment.status !== 'refunded') throw new BadRequestException('Only paid payments can be refunded');
    if (!(amount > 0)) throw new BadRequestException('Refund amount must be positive');
    const prior = await this.prisma.refund.aggregate({ where: { paymentId }, _sum: { amount: true } });
    const already = Number(prior._sum.amount ?? 0);
    if (already + amount > Number(payment.amount) + 0.001) {
      throw new BadRequestException(`Cannot refund more than was paid (already refunded ₹${already})`);
    }
    const { refundId } = await this.provider.initiateRefund(payment.providerPaymentId ?? '', amount);

    const refund = await this.prisma.refund.create({
      data: { paymentId, amount, reason, status: 'processing', providerRefundId: refundId },
    });
    // Only a full refund flips the payment; a partial one (e.g. partner discount) leaves it paid.
    if (already + amount >= Number(payment.amount) - 0.001) {
      await this.prisma.payment.update({ where: { id: paymentId }, data: { status: 'refunded' } });
    }
    return refund;
  }

  // A partner's discount lowered what an already-paid online booking costs: return the difference.
  async refundDiscountDifference(bookingId: string, newTotal: number) {
    const payment = await this.prisma.payment.findUnique({ where: { bookingId } });
    if (!payment || payment.status !== 'paid') return null;
    const prior = await this.prisma.refund.aggregate({ where: { paymentId: payment.id }, _sum: { amount: true } });
    const kept = Number(payment.amount) - Number(prior._sum.amount ?? 0);
    const delta = Math.round((kept - newTotal) * 100) / 100;
    if (delta <= 0) return null;
    try {
      return await this.refund(payment.id, delta, 'Partner discount applied');
    } catch (err) {
      this.logger.error(`Discount refund failed for booking ${bookingId}: ${(err as Error).message}`);
      return null;
    }
  }
}
