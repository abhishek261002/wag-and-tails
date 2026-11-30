/** One coupon as the store checkout lists it. Website coupons arrive in this shape from the plugin. */
export interface StoreCouponOffer {
  code: string;
  /** 'percent' of the order, 'flat' amount off the order, or an amount off each eligible 'item'. */
  discountType: 'percent' | 'flat' | 'item';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number | null;
  freeShipping: boolean;
  description: string;
  eligible: boolean;
  /** Why it cannot be used yet; empty when it can. */
  reason: string;
  /** How much more must be added to reach the minimum order; 0 when it is reached. */
  shortBy: number;
  /** What it saves on this cart now; 0 when it cannot be used. */
  discount: number;
}

/** The app's own coupons (used only when the website shop is not connected) in the same shape. */
export function offerFromAppCoupon(
  c: { code: string; description: string | null; discountType: string; discountValue: number; maxDiscount: number | null; minOrderValue: number | null; eligible: boolean; reason: string | null; discount: number },
  orderValue: number,
): StoreCouponOffer {
  return {
    code: c.code,
    discountType: c.discountType === 'percent' ? 'percent' : 'flat',
    discountValue: c.discountValue,
    maxDiscount: c.maxDiscount,
    minOrderValue: c.minOrderValue,
    freeShipping: false,
    description: c.description ?? '',
    eligible: c.eligible,
    reason: c.reason ?? '',
    shortBy: Math.max(0, (c.minOrderValue ?? 0) - orderValue),
    discount: c.discount,
  };
}
