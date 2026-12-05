import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { mustPayOnline, round2, type Decision } from './cancellation-policy.js';
import { appRules } from '../wp/wp-link.js';

/** What the money side needs to know about a cancelled booking. */
export interface CancelledBooking {
  id: string;
  customerId: string;
  partnerId: string | null;
  type: 'grooming' | 'walking';
  paymentMethod: string | null;
  paymentStatus: string;
  total: number | { toString(): string };
  couponCode: string | null;
}

export type FeeKind = 'late_cancel' | 'walk_now' | 'walker_arrived' | 'unavailable' | 'stopped';

const rs = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2)}`;

/**
 * Everything that happens to money when a booking is cancelled, decided by policy/cancellation-policy.ts:
 * a refund waits for the team to approve it, a charge is kept or put on the customer's next booking, the coupon comes
 * back, and the partner is paid for a late cancel once the charge is collected.
 * Safe to call twice for the same booking: each part is keyed on the booking.
 */
@Injectable()
export class CancelMoneyService {
  private readonly logger = new Logger(CancelMoneyService.name);

  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  async settle(b: CancelledBooking, d: Decision, ctx: { reason: string; kind: FeeKind }) {
    const out: { refundRequestId?: string; feeId?: string } = {};
    const online = b.paymentStatus === 'paid';

    // 1. A refund the team must approve. Money paid online goes back to the original payment method; money the customer paid
    //    in cash (the partner collected it) has no online payment to return to, so the team pays it back by UPI by hand.
    if (online && d.refund > 0) {
      const payment = await this.prisma.payment.findUnique({ where: { bookingId: b.id }, select: { id: true } });
      const existing = await this.prisma.refundRequest.findUnique({ where: { bookingId: b.id }, select: { id: true } });
      if (existing) out.refundRequestId = existing.id;
      else {
        const r = await this.prisma.refundRequest.create({
          data: { bookingId: b.id, customerId: b.customerId, paymentId: payment?.id ?? null, mode: payment ? 'online' : 'cash', amount: d.refund, amountAsked: d.refund, reason: ctx.reason.slice(0, 300) },
        });
        out.refundRequestId = r.id;
      }
    }

    // 2. A charge: kept from what was paid, or added to the next booking.
    if (d.fee > 0) {
      const status = d.feeOnNextBooking ? 'owed' : 'kept';
      const partnerPay = b.partnerId ? round2(d.partnerPay) : 0;
      try {
        const fee = await this.prisma.customerFee.create({
          data: {
            customerId: b.customerId, bookingId: b.id, kind: ctx.kind, amount: d.fee, status,
            partnerId: b.partnerId, partnerPay,
            // Kept from an online payment: collected already, so the partner is credited now.
            partnerPaidAt: status === 'kept' && partnerPay > 0 ? new Date() : null,
          },
        });
        out.feeId = fee.id;
      } catch (e) {
        // The unique key means this booking already has its charge (a repeated call).
        this.logger.warn(`Fee for ${b.id} was already recorded: ${(e as Error).message}`);
      }
    }

    // 3. The coupon comes back (an app coupon is counted as used again; website coupons have no use limit).
    if (d.couponBack && b.couponCode) await this.restoreCoupon(b.id, b.couponCode, b.customerId, d.couponReplacementIfExpired).catch((e) => this.logger.warn(`Coupon restore failed for ${b.id}: ${(e as Error).message}`));

    return out;
  }

  /** Give an app coupon back: the use stops counting for the customer and for the coupon's total. */
  private async restoreCoupon(bookingId: string, code: string, customerId: string, replaceIfExpired: boolean) {
    const red = await this.prisma.couponRedemption.findFirst({ where: { bookingId, coupon: { code } }, include: { coupon: true } });
    if (!red) return;
    await this.prisma.$transaction([
      this.prisma.couponRedemption.delete({ where: { id: red.id } }),
      this.prisma.coupon.update({ where: { id: red.couponId }, data: { timesUsed: { decrement: 1 } } }),
    ]);
    // Our fault (the partner or we cancelled) and the coupon has run out: give the customer a fresh one of the same value.
    if (replaceIfExpired && red.coupon.validUntil.getTime() < Date.now()) await this.replacementCoupon(red.coupon, customerId);
  }

  /** A new single-use copy of an expired app coupon, valid for 30 days, sent to the customer. */
  private async replacementCoupon(c: { code: string; description: string; discountType: any; discountValue: any; maxDiscount: any; minOrderValue: any; applicableServices: string[] }, customerId: string) {
    const code = `${c.code.slice(0, 12)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const until = new Date(Date.now() + 30 * 86_400_000);
    await this.prisma.coupon.create({
      data: {
        code, description: `Replacement for ${c.code}: ${c.description}`.slice(0, 200), discountType: c.discountType, discountValue: c.discountValue,
        maxDiscount: c.maxDiscount, minOrderValue: c.minOrderValue, applicableServices: c.applicableServices,
        usageLimitTotal: 1, usageLimitPerUser: 1, validFrom: new Date(), validUntil: until, isActive: true, source: 'app',
      },
    });
    await this.notifications.sendPush(customerId, {
      title: 'Here is a new coupon',
      body: `Sorry about the cancellation. ${c.code} had expired, so use ${code} instead. It is valid for 30 days.`,
      data: { type: 'coupon:replacement', code },
    }).catch(() => {});
  }

  // ── Charges on the next booking ──────────────────────────────────────────────────────────────────────────────────

  /** Unpaid charges that will be added to this customer's next booking. */
  async owedFees(customerId: string) {
    const rows = await this.prisma.customerFee.findMany({ where: { customerId, status: 'owed' }, orderBy: { createdAt: 'asc' } });
    return { total: round2(rows.reduce((s, f) => s + Number(f.amount), 0)), fees: rows.map((f) => ({ id: f.id, kind: f.kind, amount: Number(f.amount), createdAt: f.createdAt, bookingId: f.bookingId })) };
  }

  /** The charges as bill lines for the checkout: "Late cancellation fee (12 Dec) ₹300". Many are combined into one line. */
  async owedLines(customerId: string): Promise<{ label: string; price: number }[]> {
    const rows = await this.prisma.customerFee.findMany({ where: { customerId, status: 'owed' }, orderBy: { createdAt: 'asc' } });
    if (!rows.length) return [];
    const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    const name: Record<string, string> = { late_cancel: 'Late cancellation fee', walk_now: 'Cancellation fee', walker_arrived: 'Walker arrived fee', unavailable: 'Missed visit fee', stopped: 'Work completed' };
    if (rows.length > 3) return [{ label: `Earlier cancellation charges (${rows.length})`, price: round2(rows.reduce((s, f) => s + Number(f.amount), 0)) }];
    return rows.map((f) => ({ label: `${name[f.kind] ?? 'Cancellation fee'} (${day(f.createdAt)})`, price: Number(f.amount) }));
  }

  /** Put the customer's owed charges on a new booking's bill. Returns what was added. */
  async applyOwed(customerId: string, bookingId: string) {
    const owed = await this.prisma.customerFee.findMany({ where: { customerId, status: 'owed' } });
    if (!owed.length) return 0;
    await this.prisma.customerFee.updateMany({ where: { id: { in: owed.map((f) => f.id) }, status: 'owed' }, data: { status: 'applied', appliedBookingId: bookingId } });
    return round2(owed.reduce((s, f) => s + Number(f.amount), 0));
  }

  /** The booking carrying the charges was cancelled before it was paid: they go back to "owed". */
  async releaseApplied(bookingId: string) {
    await this.prisma.customerFee.updateMany({ where: { appliedBookingId: bookingId, status: 'applied' }, data: { status: 'owed', appliedBookingId: null } });
  }

  /** The booking carrying the charges was paid or completed: the charges are collected and the partner is credited. */
  async markCollected(bookingId: string) {
    const rows = await this.prisma.customerFee.findMany({ where: { appliedBookingId: bookingId, status: 'applied' } });
    if (!rows.length) return;
    const now = new Date();
    for (const f of rows) {
      await this.prisma.customerFee.update({
        where: { id: f.id },
        data: { status: 'kept', partnerPaidAt: Number(f.partnerPay) > 0 && f.partnerId ? now : null },
      });
    }
  }

  /**
   * The team removes a charge. Not collected means the partner is not paid for it either. A charge that was already taken
   * (kept from an online payment, or collected on a later booking) is sent back through the refund list for approval.
   */
  async waive(feeId: string, by: { id: string; name: string }, note: string) {
    const f = await this.prisma.customerFee.findUnique({ where: { id: feeId } });
    if (!f) return null;
    if (f.status === 'waived') return f;
    // Claim it first, so two people waiving together refund once.
    const claimed = await this.prisma.customerFee.updateMany({
      where: { id: feeId, status: { not: 'waived' } },
      data: { status: 'waived', waivedBy: by.name, waivedNote: note.slice(0, 300), waivedAt: new Date(), ...(f.status === 'kept' ? {} : { partnerPaidAt: null }) },
    });
    if (!claimed.count) return this.prisma.customerFee.findUnique({ where: { id: feeId } });
    const refundDue = f.status === 'kept' && Number(f.amount) > 0;
    if (refundDue) await this.refundTakenCharge(f, note).catch((e) => this.logger.warn(`Refund for waived charge ${feeId} failed: ${(e as Error).message}`));
    await this.notifications.sendPush(f.customerId, {
      title: 'A charge was removed',
      body: `We removed the ${rs(Number(f.amount))} charge from your account.${refundDue ? ` The ${rs(Number(f.amount))} you paid will be refunded after our team approves it.` : ''}`,
      data: { type: 'fee:waived' },
    }).catch(() => {});
    return this.prisma.customerFee.findUnique({ where: { id: feeId } });
  }

  /**
   * A waived charge the customer had already paid goes back to them. If the booking's own refund is still waiting, the charge is
   * added to it. Otherwise a refund of its own is raised against the booking where the money was taken (the cancelled booking,
   * or the later booking that carried the charge), online or by UPI as that booking was paid.
   */
  private async refundTakenCharge(f: { id: string; customerId: string; bookingId: string; appliedBookingId: string | null; amount: unknown }, note: string) {
    const amount = round2(Number(f.amount));
    const takenOn = f.appliedBookingId ?? f.bookingId;
    const payment = await this.prisma.payment.findUnique({ where: { bookingId: takenOn }, select: { id: true } });
    const where = await this.prisma.booking.findUnique({ where: { id: takenOn }, select: { wpRef: true } });
    const reason = `Waived charge refunded (${where?.wpRef ?? takenOn.slice(0, 8)}): ${note}`.slice(0, 300);
    const existing = await this.prisma.refundRequest.findUnique({ where: { bookingId: takenOn } });
    if (existing && (existing.status === 'pending' || existing.status === 'failed') && existing.mode === (payment ? 'online' : 'cash')) {
      await this.prisma.refundRequest.update({
        where: { id: existing.id },
        data: { amount: round2(Number(existing.amount) + amount), amountAsked: round2(Number(existing.amountAsked) + amount), reason: `${existing.reason} + ${reason}`.slice(0, 300) },
      });
      return;
    }
    await this.prisma.refundRequest.create({
      data: {
        // A booking holds one refund row; if it already has a finished one, this refund stands on its own (the reason names the charge).
        bookingId: existing ? null : takenOn, customerId: f.customerId, paymentId: payment?.id ?? null,
        mode: payment ? 'online' : 'cash', amount, amountAsked: amount, reason,
      },
    });
  }

  // ── Repeated late cancellations ──────────────────────────────────────────────────────────────────────────────────

  /** Late cancellations and missed visits in the last `lateCancelDays` days that were not waived. */
  async lateTimes(customerId: string, now = new Date()): Promise<Date[]> {
    const r = appRules();
    const since = new Date(now.getTime() - r.lateCancelDays * 86_400_000);
    const rows = await this.prisma.customerFee.findMany({
      where: { customerId, createdAt: { gte: since }, status: { not: 'waived' }, kind: { in: ['late_cancel', 'unavailable'] } },
      select: { createdAt: true },
    });
    return rows.map((x) => x.createdAt);
  }

  /** After too many late cancellations the customer may only pay online. */
  async mustPayOnline(customerId: string, now = new Date()) {
    return mustPayOnline(await this.lateTimes(customerId, now), now);
  }
}
