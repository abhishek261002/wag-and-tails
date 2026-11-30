/** Money the way it is written in India: ₹1,366 or ₹12,34,567.50. */
export function inr(amount: number | string): string {
  const n = Math.round(Number(amount) * 100) / 100;
  const [whole, paise] = Math.abs(n).toFixed(2).split('.') as [string, string];
  const grouped = whole.length > 3 ? `${whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',')},${whole.slice(-3)}` : whole;
  return `${n < 0 ? '−' : ''}₹${grouped}${paise === '00' ? '' : `.${paise}`}`;
}

export interface BillLine {
  quantity: number;
  unitPrice: number;
  /** Printed price of one unit. Missing from servers that do not send it yet. */
  mrp?: number;
}

/** One unit's MRP, never below what is charged. */
export const mrpOf = (line: BillLine) => Math.max(Number(line.mrp ?? 0), Number(line.unitPrice));

const sum = (lines: BillLine[], price: (l: BillLine) => number) => lines.reduce((s, l) => s + price(l) * l.quantity, 0);

/** How much less than MRP the cart costs. */
export function cartSavings(lines: BillLine[]): number {
  return Math.round((sum(lines, mrpOf) - sum(lines, (l) => Number(l.unitPrice))) * 100) / 100;
}

export interface QuoteTotals {
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
}

export interface Bill {
  /** The first line: the total at MRP when there is an MRP discount to show below it, else what the items cost. */
  itemTotal: number;
  mrpDiscount: number;
  couponDiscount: number;
  delivery: number;
  /** Tax added on top; 0 when prices already include it. */
  tax: number;
  toPay: number;
  /** MRP discount and coupon together. */
  saved: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const positive = (n: number) => (n > 0.5 ? round2(n) : 0);

/** The bill lines for a quote. They always add up to the quote's total, which is what is charged. */
export function buildBill(lines: BillLine[], quote: QuoteTotals): Bill {
  const cartTotal = sum(lines, (l) => Number(l.unitPrice));
  const tax = Number(quote.tax) || 0;
  // With tax included in shop prices, the quote's subtotal is lower than the prices shown: bill the shown prices.
  const included = tax > 0 && Number(quote.subtotal) < cartTotal - 0.5;
  const items = included ? cartTotal : Number(quote.subtotal);
  const addedTax = included ? 0 : tax;
  const delivery = Number(quote.shipping) || 0;
  const toPay = Number(quote.total);
  const couponDiscount = positive(items + delivery + addedTax - toPay);
  const mrpDiscount = positive(sum(lines, mrpOf) - items);
  return {
    itemTotal: round2(items + mrpDiscount),
    mrpDiscount,
    couponDiscount,
    delivery,
    tax: addedTax,
    toPay,
    saved: round2(mrpDiscount + couponDiscount),
  };
}

/** A coupon as the store checkout lists it (see the API's coupon-offers.ts). */
export interface CouponOffer {
  code: string;
  discountType: 'percent' | 'flat' | 'item';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number | null;
  freeShipping: boolean;
  description: string;
  eligible: boolean;
  reason: string;
  shortBy: number;
  discount: number;
}

/** "10% off above ₹999" */
export function offerTitle(o: CouponOffer): string {
  let text = '';
  if (o.discountValue > 0) {
    if (o.discountType === 'percent') text = `${o.discountValue}% off${o.maxDiscount ? ` up to ${inr(o.maxDiscount)}` : ''}`;
    else text = `${inr(o.discountValue)} off${o.discountType === 'item' ? ' each eligible item' : ''}`;
    if (o.freeShipping) text += ' + free delivery';
  } else if (o.freeShipping) {
    text = 'Free delivery';
  } else {
    text = 'Coupon';
  }
  return o.minOrderValue ? `${text} above ${inr(o.minOrderValue)}` : text;
}

/** Why a listed coupon cannot be used yet. */
export function offerBlocker(o: CouponOffer): string {
  if (o.eligible) return '';
  return o.shortBy > 0 ? `Add ${inr(Math.ceil(o.shortBy))} more to use this` : o.reason || 'Cannot be used on this order';
}
