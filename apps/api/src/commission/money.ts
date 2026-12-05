// Money helpers. Amounts are handled in integer paise so percentages never accumulate float error.
export const toPaise = (inr: number | string | { toString(): string }) => Math.round(Number(inr.toString()) * 100);
export const fromPaise = (paise: number) => paise / 100;

/** Rounds half up on paise, e.g. 15% of ₹999.99. */
export const percentOf = (paise: number, pct: number) => Math.round((paise * pct) / 100);

export interface PriceBreakdown {
  subtotal: number;
  couponDiscount: number;
  partnerDiscountPct: number | null;
  partnerDiscountAmount: number;
  /** The part of the partner discount that comes out of the partner's share. */
  partnerFundedAmount: number;
  discount: number;
  discountSource: 'coupon' | 'stacked' | null;
  total: number;
  commissionPct: number;
  commissionAmount: number;
  partnerShareAmount: number;
}

/**
 * Who gets what for one job. The partner is paid on the full service value, before any coupon, reward points or
 * discount: coupons and points are promotions and Wag & Tails pays for them. A partner's own discount is different:
 * `partnerFunded` of it (all of it, unless the company agreed to share) comes out of the partner's share.
 * `commissionAmount` is the platform fee on the full value. What the company actually keeps is
 * `total - partnerShareAmount`, which is below zero when a promotion is bigger than the fee.
 */
export function splitJob(total: number, discounts: number, commissionPct: number, partnerFunded = 0) {
  const value = toPaise(total) + Math.max(0, toPaise(discounts));
  const fee = percentOf(value, commissionPct);
  const funded = Math.min(Math.max(0, toPaise(partnerFunded)), value - fee);
  return { serviceValue: fromPaise(value), commissionPct, commissionAmount: fromPaise(fee), partnerShareAmount: fromPaise(value - fee - funded) };
}

type Amount = number | string | { toString(): string };

/**
 * Everything taken off a booking's price. A partner discount stacks with the coupon and reward points ('stacked'):
 * `discount` holds the coupon, points and any desk discount, `partnerDiscountAmount` the partner's own. Bookings made
 * before that rule say 'partner' (only the partner discount was taken off) or 'coupon'.
 */
export function discountsOn(b: { discount?: Amount | null; discountSource?: string | null; partnerDiscountAmount?: Amount | null }): number {
  const coupon = Number(b.discount?.toString() ?? 0);
  const partner = Number(b.partnerDiscountAmount?.toString() ?? 0);
  if (b.discountSource === 'partner') return partner;
  if (b.discountSource === 'stacked') return coupon + partner;
  return coupon;
}

/** What a job will pay a partner on `commissionPct`, for job cards and alerts before anyone has accepted it. */
export function expectedPayout(b: Parameters<typeof discountsOn>[0] & { total: Amount; partnerFundedAmount?: Amount | null }, commissionPct: number): number {
  return splitJob(Number(b.total.toString()), discountsOn(b), commissionPct, Number(b.partnerFundedAmount?.toString() ?? 0)).partnerShareAmount;
}

/**
 * The price a customer pays once a specific partner has claimed the job, and how it splits (see splitJob).
 * A partner discount and a coupon stack; the coupon is trimmed if together they would pass the subtotal.
 * `partnerSharePct` is how much of the partner discount the partner pays (100 = all of it).
 */
export function priceBooking(input: {
  subtotal: number;
  couponDiscount: number;
  partnerDiscountPct: number | null;
  partnerSharePct?: number;
  commissionPct: number;
}): PriceBreakdown {
  const sub = toPaise(input.subtotal);
  const pd = input.partnerDiscountPct && input.partnerDiscountPct > 0 ? Math.min(percentOf(sub, input.partnerDiscountPct), sub) : 0;
  const coupon = Math.min(toPaise(input.couponDiscount), sub - pd);
  const discount = pd + coupon;
  const total = sub - discount;
  const sharePct = Math.min(100, Math.max(0, input.partnerSharePct ?? 100));
  const funded = percentOf(pd, sharePct);
  const split = splitJob(fromPaise(total), fromPaise(discount), input.commissionPct, fromPaise(funded));
  return {
    subtotal: fromPaise(sub),
    couponDiscount: fromPaise(coupon),
    partnerDiscountPct: input.partnerDiscountPct ?? null,
    partnerDiscountAmount: fromPaise(pd),
    partnerFundedAmount: fromPaise(Math.min(funded, pd)),
    discount: fromPaise(discount),
    discountSource: pd > 0 ? 'stacked' : coupon > 0 ? 'coupon' : null,
    total: fromPaise(total),
    commissionPct: input.commissionPct,
    commissionAmount: split.commissionAmount,
    partnerShareAmount: split.partnerShareAmount,
  };
}
