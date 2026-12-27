import AsyncStorage from '@react-native-async-storage/async-storage';
import { wagApi } from './api';
import { payWithProvider, type ProviderPayment } from './razorpay';

/** The partner has paid, but our server has not confirmed it yet. Never answer this with "pay again". */
export class PaymentUncertainError extends Error {
  constructor() {
    super("We are checking your payment. Please don't pay again.");
    this.name = 'PaymentUncertainError';
  }
}
export const isUncertain = (err: unknown): err is PaymentUncertainError => err instanceof PaymentUncertainError;

// Payments the payment window reported as made and the server has not confirmed yet, by store order or dues.
// Kept on the phone, so closing the page or the app cannot turn "check again" back into "pay again".
type Payer = { contact: string; email: string; name: string };
interface Paid { paymentId: string; method: 'upi' | 'card'; proof: ProviderPayment }
const PAID_KEY = 'wag_partner_unconfirmed_payments';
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
/** Whether this was paid and only waits for our confirmation. */
export const isUnconfirmed = async (key: string) => !!(await unconfirmed())[key];

/** Tells the server about a payment that was made. Safe to repeat: it is the same payment each time. */
async function confirmPaid<T>(key: string, paid: Paid, confirm: (paid: Paid) => Promise<T>): Promise<T> {
  for (const wait of [0, 1500, 3000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const answer = await confirm(paid);
      await remember(key, null);
      return answer;
    } catch (err: any) {
      // A clear refusal will not change by asking again at once.
      if (err?.statusCode >= 400 && err?.statusCode < 500) break;
    }
  }
  throw new PaymentUncertainError();
}

async function pay<T>(key: string, method: Paid['method'], description: string, createOrder: () => Promise<{ paymentId: string; amount: number; providerOrderId: string; keyId: string | null; payer?: Payer }>, confirm: (paid: Paid) => Promise<T>): Promise<T> {
  const already = (await unconfirmed())[key];
  if (already) return confirmPaid(key, already, confirm);
  const order = await createOrder();
  const proof = await payWithProvider({ keyId: order.keyId, providerOrderId: order.providerOrderId, amountInr: order.amount, description, payer: order.payer });
  const paid: Paid = { paymentId: order.paymentId, method, proof };
  await remember(key, paid);
  return confirmPaid(key, paid, confirm);
}

/**
 * Pay for a store order. Throws if the payment window is closed or fails, and PaymentUncertainError if it was paid but
 * could not be confirmed; calling it again then only asks the server again.
 */
export const payForStoreOrder = (order: { id: string; orderNumber?: string }, method: 'upi' | 'card' = 'upi') =>
  pay(
    `order:${order.id}`, method, `Order ${order.orderNumber ?? ''}`.trim(),
    async () => { const o = await wagApi.payments.createStoreOrderPayment(order.id); return { paymentId: o.payment.id, amount: Number(o.payment.amount), providerOrderId: o.providerOrderId, keyId: o.keyId, payer: o.payer }; },
    (paid) => wagApi.payments.confirm(paid.paymentId, { method: paid.method, providerPaymentId: paid.proof.providerPaymentId, signature: paid.proof.signature }),
  );

/** Pay the commission owed. One key per partner, so two people sharing a phone never mix. */
export const payDues = (userId: string) =>
  pay(
    `dues:${userId}`, 'upi', 'Wag & Tails commission dues',
    async () => { const o = await wagApi.partner.createDuesOrder(); return { paymentId: o.commissionPaymentId, amount: o.amount, providerOrderId: o.providerOrderId, keyId: o.keyId, payer: o.payer }; },
    (paid) => wagApi.partner.confirmDuesPayment({ commissionPaymentId: paid.paymentId, providerPaymentId: paid.proof.providerPaymentId, signature: paid.proof.signature }),
  );
