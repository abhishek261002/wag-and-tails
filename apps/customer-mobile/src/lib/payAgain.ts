import { wagApi } from './api';
import { payWithProvider } from './razorpay';

/** The time held for an unpaid online booking (the website keeps the slot for 20 minutes). */
export const PAY_HOLD_MINUTES = 20;

/** When an unpaid online booking's held time runs out. */
export function heldUntil(createdAt: string | Date | undefined | null): Date | null {
  if (!createdAt) return null;
  const t = new Date(createdAt).getTime();
  return Number.isNaN(t) ? null : new Date(t + PAY_HOLD_MINUTES * 60_000);
}

/** An online booking still waiting for its payment, inside the held time. */
export function canPayNow(b: { status?: string; paymentMethod?: string | null; paymentStatus?: string | null; createdAt?: string } | null | undefined, now = Date.now()) {
  if (!b || b.status !== 'pending_payment' || b.paymentMethod === 'cash_after_service' || b.paymentStatus === 'paid') return false;
  const until = heldUntil(b.createdAt);
  return !until || until.getTime() > now;
}

/**
 * Pay for a booking that already exists (the same booking, so no second one is made).
 * Opens the payment window and confirms it with the server. Throws if the customer closes it or it fails.
 */
export async function payForBooking(bookingId: string, description: string) {
  const order = await wagApi.payments.createOrder(bookingId);
  const paid = await payWithProvider({
    keyId: order.keyId,
    providerOrderId: order.providerOrderId,
    amountInr: Number(order.payment.amount),
    description,
  });
  await wagApi.payments.confirm(order.payment.id, { method: 'upi', providerPaymentId: paid.providerPaymentId, signature: paid.signature });
}
