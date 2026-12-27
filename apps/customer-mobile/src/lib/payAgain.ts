import AsyncStorage from '@react-native-async-storage/async-storage';
import { wagApi } from './api';
import { payWithProvider, type ProviderPayment } from './razorpay';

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

/** The customer has paid, but our server has not confirmed it yet. Never answer this with "pay again". */
export class PaymentUncertainError extends Error {
  constructor() {
    super("We are checking your payment. Please don't pay again.");
    this.name = 'PaymentUncertainError';
  }
}
export const isUncertain = (err: unknown): err is PaymentUncertainError => err instanceof PaymentUncertainError;

// Payments the payment window reported as made and the server has not confirmed yet, by booking or store order.
// Kept on the phone, so closing the page or the app cannot turn "check again" back into "pay again".
type Payer = { contact: string; email: string; name: string };
interface Paid { paymentId: string; method: 'upi' | 'card'; proof: ProviderPayment }
const PAID_KEY = 'wag_unconfirmed_payments';
let paidList: Record<string, Paid> | null = null;
async function unconfirmed() {
  if (!paidList) {
    const saved = await AsyncStorage.getItem(PAID_KEY).then((raw) => (raw ? JSON.parse(raw) : {})).catch(() => ({}));
    paidList ??= saved as Record<string, Paid>;
  }
  return paidList;
}
async function remember(key: string, paid: Paid | null) {
  const all = await unconfirmed();
  if (paid) all[key] = paid; else delete all[key];
  await AsyncStorage.setItem(PAID_KEY, JSON.stringify(all)).catch(() => {});
}
/** Whether this booking or order was paid and only waits for our confirmation. */
export const isUnconfirmed = async (kind: 'booking' | 'order', id: string) => !!(await unconfirmed())[`${kind}:${id}`];

/** Tells the server about a payment that was made. Safe to repeat: it is the same payment each time. */
async function confirmPaid(key: string, paid: Paid) {
  for (const wait of [0, 1500, 3000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      await wagApi.payments.confirm(paid.paymentId, { method: paid.method, providerPaymentId: paid.proof.providerPaymentId, signature: paid.proof.signature });
      await remember(key, null);
      return;
    } catch (err: any) {
      // A clear refusal will not change by asking again at once.
      if (err?.statusCode >= 400 && err?.statusCode < 500) break;
    }
  }
  throw new PaymentUncertainError();
}

async function pay(key: string, method: Paid['method'], description: string, createOrder: () => Promise<{ payment: any; providerOrderId: string; keyId: string | null; payer?: Payer }>) {
  const already = (await unconfirmed())[key];
  if (already) return confirmPaid(key, already);
  const order = await createOrder();
  const proof = await payWithProvider({
    keyId: order.keyId,
    providerOrderId: order.providerOrderId,
    amountInr: Number(order.payment.amount),
    description,
    payer: order.payer,
  });
  const paid: Paid = { paymentId: order.payment.id, method, proof };
  await remember(key, paid);
  await confirmPaid(key, paid);
}

/**
 * Pay for a booking that already exists (the same booking, so no second one is made).
 * Opens the payment window and confirms it with the server. Throws if the customer closes it or it fails, and
 * PaymentUncertainError if they paid but it could not be confirmed; calling it again then only asks the server again.
 */
export const payForBooking = (bookingId: string, description: string) =>
  pay(`booking:${bookingId}`, 'upi', description, () => wagApi.payments.createOrder(bookingId));

/** The same for a store order. */
export const payForStoreOrder = (order: { id: string; orderNumber?: string }, method: 'upi' | 'card' = 'upi') =>
  pay(`order:${order.id}`, method, `Order ${order.orderNumber ?? ''}`.trim(), () => wagApi.payments.createStoreOrderPayment(order.id));
