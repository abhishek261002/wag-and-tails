// Plain words for the codes the server uses, so no screen shows "cash_after_service" or "out_for_delivery".

const tidy = (s: string) => {
  const t = String(s ?? '').replace(/_/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
};

const PAYMENT: Record<string, string> = {
  cash_after_service: 'Pay after service', upi: 'UPI', card: 'Card', wallet: 'Wallet', cod: 'Cash on delivery', netbanking: 'Net banking', pending: 'Not paid yet',
};
const ORDER: Record<string, string> = {
  placed: 'Order placed', packed: 'Packed', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled', refunded: 'Refunded',
};
const JOB: Record<string, string> = {
  draft: 'Draft', pending_payment: 'Waiting for payment', confirmed: 'Confirmed', needs_partner: 'Needs a partner', assigned: 'Assigned',
  partner_on_the_way: 'On the way', arrived: 'Arrived', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled',
  refunded: 'Refunded', searching_partner: 'Finding a partner', accepted: 'Accepted', expired: 'Expired',
};
const TICKET: Record<string, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
const PAYOUT: Record<string, string> = {
  pending: 'Pending', requested: 'Requested', approved: 'Approved', processing: 'Being paid', paid: 'Paid', failed: 'Failed',
};

const pick = (map: Record<string, string>) => (key: string | null | undefined) => (key ? map[key] ?? tidy(key) : '');

export const paymentLabel = pick(PAYMENT);
export const orderStatusLabel = pick(ORDER);
export const jobStatusLabel = pick(JOB);
export const ticketStatusLabel = pick(TICKET);
export const payoutStatusLabel = pick(PAYOUT);

/** How an order was paid, in one line. An order that is refunded or was cancelled unpaid is no longer waiting for money. */
export function orderPaymentLabel(o: { status: string; paymentMethod: string; paymentStatus: string }): string {
  if (o.status === 'refunded' || o.paymentStatus === 'refunded') return 'Refunded';
  if (o.paymentMethod === 'cod') return 'Cash on delivery';
  if (o.paymentStatus === 'paid') return 'Paid online';
  return o.status === 'cancelled' ? 'Not paid' : 'Awaiting payment';
}
