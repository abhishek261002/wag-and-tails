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
  discount: number;
  discountSource: 'coupon' | 'partner' | null;
  total: number;
  commissionPct: number;
  commissionAmount: number;
  partnerShareAmount: number;
}

/**
 * Who gets what for one job. The partner is paid on the full service value, before any coupon, reward points or
 * discount: those are promotions and Wag & Tails pays for them. `commissionAmount` is the platform fee on that full
 * value. What the company actually keeps is `total - partnerShareAmount`, which is below zero when a promotion is
 * bigger than the fee.
 */
export function splitJob(total: number, discounts: number, commissionPct: number) {
  const value = toPaise(total) + Math.max(0, toPaise(discounts));
  const fee = percentOf(value, commissionPct);
  return { serviceValue: fromPaise(value), commissionPct, commissionAmount: fromPaise(fee), partnerShareAmount: fromPaise(value - fee) };
}

type Amount = number | string | { toString(): string };

/**
 * Everything taken off a booking's price. A coupon and a partner discount are never both taken off; for website
 * bookings `discount` holds the coupon, reward points and any discount the desk gave, together.
 */
export function discountsOn(b: { discount?: Amount | null; discountSource?: string | null; partnerDiscountAmount?: Amount | null }): number {
  return Number((b.discountSource === 'partner' ? b.partnerDiscountAmount : b.discount)?.toString() ?? 0);
}

/** What a job will pay a partner on `commissionPct`, for job cards and alerts before anyone has accepted it. */
export function expectedPayout(b: Parameters<typeof discountsOn>[0] & { total: Amount }, commissionPct: number): number {
  return splitJob(Number(b.total.toString()), discountsOn(b), commissionPct).partnerShareAmount;
}

/**
 * The price a customer pays once a specific partner has claimed the job, and how it splits (see splitJob).
 * A partner discount and a coupon are never stacked: whichever gives the customer more wins.
 */
export function priceBooking(input: {
  subtotal: number;
  couponDiscount: number;
  partnerDiscountPct: number | null;
  commissionPct: number;
}): PriceBreakdown {
  const sub = toPaise(input.subtotal);
  const coupon = Math.min(toPaise(input.couponDiscount), sub);
  const pd = input.partnerDiscountPct && input.partnerDiscountPct > 0 ? percentOf(sub, input.partnerDiscountPct) : 0;
  const partnerWins = pd > coupon;
  const discount = partnerWins ? pd : coupon;
  const total = sub - discount;
  const split = splitJob(fromPaise(total), fromPaise(discount), input.commissionPct);
  return {
    subtotal: fromPaise(sub),
    couponDiscount: fromPaise(coupon),
    partnerDiscountPct: input.partnerDiscountPct ?? null,
    partnerDiscountAmount: fromPaise(pd),
    discount: fromPaise(discount),
    discountSource: discount === 0 ? null : partnerWins ? 'partner' : 'coupon',
    total: fromPaise(total),
    commissionPct: input.commissionPct,
    commissionAmount: split.commissionAmount,
    partnerShareAmount: split.partnerShareAmount,
  };
}
