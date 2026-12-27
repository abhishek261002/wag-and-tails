import { createHmac } from 'crypto';
import { PaymentsService } from './payments.service.js';

// The webhook logic on its own, with the database stubbed. The real flow is covered by test/e2e/payments-webhook.e2e.ts.
function service(prisma: any) {
  const s: any = Object.create(PaymentsService.prototype);
  s.prisma = prisma;
  s.provider = { name: 'razorpay' };
  s.logger = { error: jest.fn(), warn: jest.fn(), log: jest.fn() };
  s.markPaid = jest.fn(async () => ({}));
  return s as PaymentsService & { markPaid: jest.Mock };
}
const captured = (order: string, pay: string, method = 'card') => ({ event: 'payment.captured', payload: { payment: { entity: { id: pay, order_id: order, method } } } });

describe('Razorpay webhook rules', () => {
  const old = process.env['RAZORPAY_WEBHOOK_SECRET'];
  afterEach(() => { process.env['RAZORPAY_WEBHOOK_SECRET'] = old; if (old === undefined) delete process.env['RAZORPAY_WEBHOOK_SECRET']; });

  it('is off without a secret, and a signature must match the exact body', () => {
    delete process.env['RAZORPAY_WEBHOOK_SECRET'];
    const s = service({});
    expect(s.webhookEnabled).toBe(false);
    expect(s.verifyWebhookSignature('{}', 'abc')).toBe(false);
    process.env['RAZORPAY_WEBHOOK_SECRET'] = 'shh';
    expect(s.webhookEnabled).toBe(true);
    const body = '{"event":"payment.captured"}';
    const sig = createHmac('sha256', 'shh').update(body).digest('hex');
    expect(s.verifyWebhookSignature(body, sig)).toBe(true);
    expect(s.verifyWebhookSignature(body + ' ', sig)).toBe(false);
    expect(s.verifyWebhookSignature(body, '')).toBe(false);
    expect(s.verifyWebhookSignature(body, sig.slice(0, -1))).toBe(false);
  });

  it('marks a pending booking or order payment paid, with the real method', async () => {
    const s = service({ payment: { findFirst: jest.fn(async () => ({ id: 'p1', status: 'pending' })) } });
    expect(await s.handleWebhookEvent(captured('order_1', 'pay_1', 'upi'))).toEqual({ handled: 'payment_paid' });
    expect(s.markPaid).toHaveBeenCalledWith('p1', 'upi', 'pay_1');
  });

  it('does nothing for a payment that is already paid', async () => {
    const s = service({ payment: { findFirst: jest.fn(async () => ({ id: 'p1', status: 'paid' })) } });
    expect(await s.handleWebhookEvent(captured('order_1', 'pay_1'))).toEqual({ handled: 'already_paid' });
    expect(s.markPaid).not.toHaveBeenCalled();
  });

  it('a second, different payment is put on the refund list and changes nothing else', async () => {
    const create = jest.fn(async () => ({}));
    const row = { id: 'p1', status: 'paid', providerPaymentId: 'pay_1', bookingId: 'b1', orderId: null, userId: 'u1', amount: 999 };
    const s = service({ payment: { findFirst: jest.fn(async () => row) }, refundRequest: { create } });
    const ev = captured('order_0', 'pay_2') as any;
    ev.payload.payment.entity.amount = 99900;
    expect(await s.handleWebhookEvent(ev)).toEqual({ handled: 'paid_twice' });
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ providerPaymentId: 'pay_2', amount: 999, customerId: 'u1' }) });
    expect(s.markPaid).not.toHaveBeenCalled();
  });

  it('pays partner commission dues once and records it in their account', async () => {
    const dues = { id: 'd1', partnerId: 'u9', amount: 450, status: 'pending' };
    const prisma = {
      payment: { findFirst: jest.fn(async () => null) },
      commissionPayment: { findFirst: jest.fn(async () => dues), updateMany: jest.fn(async () => ({ count: 1 })) },
      partnerLedgerEntry: { create: jest.fn(async () => ({})) },
    };
    const s = service(prisma);
    expect(await s.handleWebhookEvent(captured('order_d', 'pay_d'))).toEqual({ handled: 'dues_paid' });
    expect(prisma.partnerLedgerEntry.create).toHaveBeenCalledWith({ data: expect.objectContaining({ partnerId: 'u9', type: 'commission_paid', amount: -450 }) });
    // a second delivery finds nothing to flip, so nothing is booked twice
    prisma.commissionPayment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.partnerLedgerEntry.create.mockClear();
    await s.handleWebhookEvent(captured('order_d', 'pay_d'));
    expect(prisma.partnerLedgerEntry.create).not.toHaveBeenCalled();
  });

  it('acknowledges an unknown order and unrelated events without doing anything', async () => {
    const prisma = { payment: { findFirst: jest.fn(async () => null) }, commissionPayment: { findFirst: jest.fn(async () => null) } };
    const s = service(prisma);
    expect(await s.handleWebhookEvent(captured('order_none', 'pay_none'))).toEqual({ handled: 'unknown_order' });
    expect(await s.handleWebhookEvent({ event: 'payment.authorized', payload: {} })).toEqual({ handled: 'ignored' });
    expect(await s.handleWebhookEvent({})).toEqual({ handled: 'ignored' });
  });

  it('a refund event updates our record; a failed one puts the request back with the team', async () => {
    const prisma = { refund: { updateMany: jest.fn(async () => ({})) }, refundRequest: { updateMany: jest.fn(async () => ({})) } };
    const s = service(prisma);
    await s.handleWebhookEvent({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_1' } } } });
    expect(prisma.refund.updateMany).toHaveBeenCalledWith({ where: { providerRefundId: 'rfnd_1' }, data: { status: 'processed' } });
    expect(prisma.refundRequest.updateMany).not.toHaveBeenCalled();
    await s.handleWebhookEvent({ event: 'refund.failed', payload: { refund: { entity: { id: 'rfnd_2' } } } });
    expect(prisma.refundRequest.updateMany).toHaveBeenCalledWith({ where: { providerRefundId: 'rfnd_2' }, data: expect.objectContaining({ status: 'failed' }) });
  });
});
