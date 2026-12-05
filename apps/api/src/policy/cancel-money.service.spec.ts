import { CancelMoneyService, type CancelledBooking } from './cancel-money.service.js';
import { decideCancel } from './cancel-quote.js';
import { cancelledByUs } from './cancellation-policy.js';
import { DEFAULT_APP_RULES } from '../wp/wp-link.js';

const R = DEFAULT_APP_RULES;
const NOW = new Date('2026-12-04T12:00:00Z');
const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

const baseCoupon = { code: 'FIRST100', description: '₹100 off', discountType: 'flat', discountValue: 100, maxDiscount: null, minOrderValue: null, applicableServices: ['grooming'] };
function fakePrisma(over: Record<string, unknown> = {}) {
  const created: Record<string, any[]> = { refundRequest: [], customerFee: [] };
  const p: any = {
    payment: { findUnique: jest.fn(async () => ({ id: 'pay1' })) },
    refundRequest: { findUnique: jest.fn(async () => null), create: jest.fn(async ({ data }: any) => { created['refundRequest']!.push(data); return { id: 'rr1', ...data }; }) },
    customerFee: {
      create: jest.fn(async ({ data }: any) => { created['customerFee']!.push(data); return { id: 'fee1', ...data }; }),
      findMany: jest.fn(async () => []),
    },
    couponRedemption: { findFirst: jest.fn(async () => ({ id: 'cr1', couponId: 'c1', coupon: { ...baseCoupon, validUntil: new Date(Date.now() + 86_400_000) } })), delete: jest.fn(async () => ({})) },
    coupon: { update: jest.fn(async () => ({})), create: jest.fn(async ({ data }: any) => ({ id: 'c2', ...data })) },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops)),
    ...over,
  };
  return { p, created };
}
const booking = (o: Partial<CancelledBooking> = {}): CancelledBooking => ({
  id: 'b1', customerId: 'u1', partnerId: 'p1', type: 'grooming', paymentMethod: 'upi', paymentStatus: 'paid', total: 1200, couponCode: 'FIRST100', ...o,
});
const facts = (o: Record<string, unknown> = {}) => ({
  type: 'grooming' as const, status: 'assigned', paymentMethod: 'upi', paymentStatus: 'paid', total: 1200, couponCode: 'FIRST100',
  scheduledAt: inHours(30), firstStatus: 'pending_payment', acceptedAt: inHours(-5), ...o,
});
const push = jest.fn(async () => undefined);
const svc = (p: any) => new CancelMoneyService(p, { sendPush: push } as any);

describe('cancellation money', () => {
  it('free cancel of a paid booking: full refund waits for approval, no charge, coupon returns', async () => {
    const { p, created } = fakePrisma();
    const d = decideCancel(facts(), NOW, R).d;
    await svc(p).settle(booking(), d, { reason: 'Plans changed', kind: 'late_cancel' });
    expect(created['refundRequest']![0]).toMatchObject({ amount: 1200, amountAsked: 1200, mode: 'online', paymentId: 'pay1' });
    expect(created['customerFee']).toHaveLength(0);
    expect(p.couponRedemption.delete).toHaveBeenCalled();
    expect(p.coupon.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { timesUsed: { decrement: 1 } } });
  });

  it('late cancel, paid online: ₹300 kept and the partner credited now; ₹900 refund waits; coupon stays used', async () => {
    const { p, created } = fakePrisma();
    const d = decideCancel(facts({ scheduledAt: inHours(6) }), NOW, R).d;
    await svc(p).settle(booking(), d, { reason: 'Plans changed', kind: 'late_cancel' });
    expect(created['refundRequest']![0]).toMatchObject({ amount: 900 });
    expect(created['customerFee']![0]).toMatchObject({ status: 'kept', amount: 300, partnerPay: 300, partnerId: 'p1' });
    expect(created['customerFee']![0].partnerPaidAt).toBeInstanceOf(Date);
    expect(p.couponRedemption.delete).not.toHaveBeenCalled();
  });

  it('late cancel, pay after: no refund; ₹300 is owed and the partner is paid only once it is collected', async () => {
    const { p, created } = fakePrisma();
    const d = decideCancel(facts({ scheduledAt: inHours(6), paymentMethod: 'cash_after_service', paymentStatus: 'pending' }), NOW, R).d;
    await svc(p).settle(booking({ paymentMethod: 'cash_after_service', paymentStatus: 'pending' }), d, { reason: 'Plans changed', kind: 'late_cancel' });
    expect(created['refundRequest']).toHaveLength(0);
    expect(created['customerFee']![0]).toMatchObject({ status: 'owed', amount: 300, partnerPay: 300, partnerPaidAt: null });
  });

  it('a booking with no partner never creates partner pay', async () => {
    const { p, created } = fakePrisma();
    const d = decideCancel(facts({ scheduledAt: inHours(6), paymentMethod: 'cash_after_service', paymentStatus: 'pending' }), NOW, R).d;
    await svc(p).settle(booking({ partnerId: null, paymentMethod: 'cash_after_service', paymentStatus: 'pending' }), d, { reason: 'x', kind: 'late_cancel' });
    expect(created['customerFee']![0]).toMatchObject({ partnerPay: 0, partnerId: null });
  });

  it('cancelled by us: a full refund request for what was paid', async () => {
    const { p, created } = fakePrisma();
    await svc(p).settle(booking({ total: 800 }), cancelledByUs(800), { reason: 'Cancelled by the desk', kind: 'late_cancel' });
    expect(created['refundRequest']![0]).toMatchObject({ amount: 800 });
    expect(created['customerFee']).toHaveLength(0);
  });

  it('our fault and the coupon had expired: a fresh single-use coupon is made and sent; not when the coupon is still valid', async () => {
    push.mockClear();
    const expired = fakePrisma({
      couponRedemption: { findFirst: jest.fn(async () => ({ id: 'cr1', couponId: 'c1', coupon: { ...baseCoupon, validUntil: new Date(Date.now() - 86_400_000) } })), delete: jest.fn(async () => ({})) },
    });
    await svc(expired.p).settle(booking(), cancelledByUs(1200), { reason: 'Partner withdrew', kind: 'late_cancel' });
    const made = expired.p.coupon.create.mock.calls[0][0].data;
    expect(made).toMatchObject({ discountValue: 100, usageLimitTotal: 1, usageLimitPerUser: 1, source: 'app', isActive: true });
    expect(made.code).toMatch(/^FIRST100-[A-Z0-9]+$/);
    expect(made.validUntil.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    expect(push).toHaveBeenCalledWith('u1', expect.objectContaining({ data: expect.objectContaining({ type: 'coupon:replacement' }) }));
    const valid = fakePrisma();
    await svc(valid.p).settle(booking(), cancelledByUs(1200), { reason: 'Partner withdrew', kind: 'late_cancel' });
    expect(valid.p.coupon.create).not.toHaveBeenCalled();
  });

  it('a customer-caused free cancel never makes a replacement, even for an expired coupon', async () => {
    const expired = fakePrisma({
      couponRedemption: { findFirst: jest.fn(async () => ({ id: 'cr1', couponId: 'c1', coupon: { ...baseCoupon, validUntil: new Date(Date.now() - 86_400_000) } })), delete: jest.fn(async () => ({})) },
    });
    await svc(expired.p).settle(booking(), decideCancel(facts(), NOW, R).d, { reason: 'Plans changed', kind: 'late_cancel' });
    expect(expired.p.coupon.create).not.toHaveBeenCalled();
  });

  it('a repeated cancel does not create a second refund request', async () => {
    const { p, created } = fakePrisma({ refundRequest: { findUnique: jest.fn(async () => ({ id: 'rr0' })), create: jest.fn() } });
    const out = await svc(p).settle(booking(), cancelledByUs(1200), { reason: 'again', kind: 'late_cancel' });
    expect(out.refundRequestId).toBe('rr0');
    expect(p.refundRequest.create).not.toHaveBeenCalled();
    expect(created['customerFee']).toHaveLength(0);
  });

  it('a customer who paid cash and is owed money gets a UPI refund request (nothing online to return to)', async () => {
    const { p, created } = fakePrisma({ payment: { findUnique: jest.fn(async () => null) } });
    await svc(p).settle(booking({ paymentMethod: 'cash_after_service' }), cancelledByUs(1200), { reason: 'Service stopped', kind: 'stopped' });
    expect(created['refundRequest']![0]).toMatchObject({ mode: 'cash', paymentId: null, amount: 1200 });
  });

  describe('waiving a charge that was already taken', () => {
    const kept = { id: 'f1', customerId: 'u1', bookingId: 'b1', appliedBookingId: null, status: 'kept', amount: 300, partnerPaidAt: new Date() };
    const waivePrisma = (over: Record<string, unknown> = {}) => fakePrisma({
      customerFee: { findUnique: jest.fn(async () => kept), updateMany: jest.fn(async () => ({ count: 1 })) },
      booking: { findUnique: jest.fn(async () => ({ wpRef: 'WT-1' })) },
      refundRequest: { findUnique: jest.fn(async () => null), create: jest.fn(async ({ data }: any) => ({ id: 'rr9', ...data })), update: jest.fn(async () => ({})) },
      ...over,
    });
    it('a charge kept from an online payment is refunded: a new request against that booking', async () => {
      const { p } = waivePrisma();
      await svc(p).waive('f1', { id: '', name: 'Riya (team)' }, 'Emergency');
      expect(p.refundRequest.create.mock.calls[0][0].data).toMatchObject({ bookingId: 'b1', mode: 'online', paymentId: 'pay1', amount: 300 });
    });
    it('if that booking\'s refund is still waiting, the charge is added to it instead', async () => {
      const { p } = waivePrisma({ refundRequest: { findUnique: jest.fn(async () => ({ id: 'rr0', status: 'pending', mode: 'online', amount: 900, amountAsked: 900, reason: 'Plans changed' })), create: jest.fn(), update: jest.fn(async () => ({})) } });
      await svc(p).waive('f1', { id: '', name: 'Riya (team)' }, 'Emergency');
      expect(p.refundRequest.create).not.toHaveBeenCalled();
      expect(p.refundRequest.update.mock.calls[0][0].data).toMatchObject({ amount: 1200, amountAsked: 1200 });
    });
    it('a finished refund on that booking: the charge is refunded on its own', async () => {
      const { p } = waivePrisma({ refundRequest: { findUnique: jest.fn(async () => ({ id: 'rr0', status: 'paid', mode: 'online', amount: 900, amountAsked: 900, reason: 'x' })), create: jest.fn(async ({ data }: any) => ({ id: 'rr9', ...data })), update: jest.fn() } });
      await svc(p).waive('f1', { id: '', name: 'Riya (team)' }, 'Emergency');
      expect(p.refundRequest.create.mock.calls[0][0].data).toMatchObject({ bookingId: null, amount: 300, paymentId: 'pay1' });
    });
    it('a charge that was only owed (never taken) needs no refund', async () => {
      const { p } = waivePrisma({ customerFee: { findUnique: jest.fn(async () => ({ ...kept, status: 'owed' })), updateMany: jest.fn(async () => ({ count: 1 })) } });
      await svc(p).waive('f1', { id: '', name: 'Riya (team)' }, 'Emergency');
      expect(p.refundRequest.create).not.toHaveBeenCalled();
    });
    it('waiving twice refunds once', async () => {
      const { p } = waivePrisma({ customerFee: { findUnique: jest.fn(async () => kept), updateMany: jest.fn(async () => ({ count: 0 })) } });
      await svc(p).waive('f1', { id: '', name: 'Riya (team)' }, 'Emergency');
      expect(p.refundRequest.create).not.toHaveBeenCalled();
    });
  });

  it('owed charges become bill lines with their date; many are combined', async () => {
    const row = (n: number, kind = 'late_cancel') => ({ id: `f${n}`, kind, amount: 300, createdAt: new Date('2026-12-12T08:00:00Z') });
    const one = fakePrisma({ customerFee: { findMany: jest.fn(async () => [row(1)]) } });
    expect(await svc(one.p).owedLines('u1')).toEqual([{ label: 'Late cancellation fee (12 Dec)', price: 300 }]);
    const many = fakePrisma({ customerFee: { findMany: jest.fn(async () => [row(1), row(2), row(3), row(4)]) } });
    expect(await svc(many.p).owedLines('u1')).toEqual([{ label: 'Earlier cancellation charges (4)', price: 1200 }]);
    const none = fakePrisma({ customerFee: { findMany: jest.fn(async () => []) } });
    expect(await svc(none.p).owedLines('u1')).toEqual([]);
  });

  it('three late cancels in 90 days switch pay-after off; waived ones do not count', async () => {
    const recent = [1, 2, 3].map((n) => ({ createdAt: new Date(Date.now() - n * 86_400_000) }));
    const three = fakePrisma({ customerFee: { findMany: jest.fn(async () => recent) } });
    expect(await svc(three.p).mustPayOnline('u1')).toBe(true);
    const two = fakePrisma({ customerFee: { findMany: jest.fn(async () => recent.slice(0, 2)) } });
    expect(await svc(two.p).mustPayOnline('u1')).toBe(false);
    // the query itself leaves waived charges out
    expect(three.p.customerFee.findMany.mock.calls[0][0].where.status).toEqual({ not: 'waived' });
  });
});
