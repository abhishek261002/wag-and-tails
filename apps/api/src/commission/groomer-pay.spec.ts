import { CommissionService } from './commission.service';
import { discountsOn, expectedPayout, priceBooking, splitJob } from './money';
import { websiteDiscounts } from '../wp/wp-ingest.service';

// The rule: coupons, reward points and discounts are the company's cost. The groomer is paid on the full service value.

describe('splitting a discounted job', () => {
  it('pays the groomer as if there were no discount', () => {
    expect(splitJob(700, 300, 20)).toEqual({ serviceValue: 1000, commissionPct: 20, commissionAmount: 200, partnerShareAmount: 800 });
    expect(splitJob(1000, 0, 20).partnerShareAmount).toBe(800);
  });

  it('does the same when a partner claims a job, for a coupon or a partner discount', () => {
    const coupon = priceBooking({ subtotal: 1000, couponDiscount: 300, partnerDiscountPct: null, commissionPct: 20 });
    expect([coupon.total, coupon.partnerShareAmount, coupon.commissionAmount]).toEqual([700, 800, 200]);
    const own = priceBooking({ subtotal: 999.99, couponDiscount: 0, partnerDiscountPct: 15, commissionPct: 20 });
    expect([own.total, own.partnerShareAmount]).toEqual([849.99, 799.99]);
  });

  it('counts whichever discount was really taken off', () => {
    expect(discountsOn({ discount: 300, discountSource: 'coupon', partnerDiscountAmount: 0 })).toBe(300);
    expect(discountsOn({ discount: 50, discountSource: 'partner', partnerDiscountAmount: 150 })).toBe(150);
    expect(expectedPayout({ total: 700, discount: 300 }, 20)).toBe(800);
  });

  it("includes the website's coupon, points and desk discount", () => {
    expect(websiteDiscounts({ discount: 100, ptsDiscount: 99, extraDiscount: '50' })).toBe(249);
    expect(websiteDiscounts({})).toBe(0);
  });
});

describe('settling a finished job', () => {
  const run = async (booking: Record<string, unknown>, duesBefore = 0) => {
    const row = {
      id: '11111111-2222-3333-4444-555555555555', partnerId: 'p1', status: 'completed', commissionPct: 20, commissionAmount: 0,
      partnerShareAmount: 0, discount: 0, discountSource: null, partnerDiscountAmount: 0, collectedAt: null, collectedMethod: null,
      collectedAmount: null, paymentMethod: 'cash_after_service', paymentStatus: 'pending', ...booking,
    };
    const ledger: any[] = [];
    const payouts: any[] = [];
    const updates: any[] = [];
    const tx = {
      partnerLedgerEntry: { create: jest.fn(async ({ data }: any) => ledger.push(data)) },
      payout: { create: jest.fn(async ({ data }: any) => payouts.push(data)) },
      booking: { update: jest.fn(async ({ data }: any) => updates.push(data)) },
    };
    const prisma = {
      booking: { ...tx.booking, updateMany: jest.fn(async () => ({ count: 1 })), findUnique: jest.fn(async () => row), findUniqueOrThrow: jest.fn(async () => row) },
      partnerProfile: { update: jest.fn(async () => ({})), findUniqueOrThrow: jest.fn(async () => ({ employmentType: 'freelance', commissionPct: null })), findUnique: jest.fn(async () => ({ commissionPct: null, commissionLimitOverride: null })) },
      partnerLedgerEntry: { ...tx.partnerLedgerEntry, groupBy: jest.fn(async () => (duesBefore ? [{ partnerId: 'p1', _sum: { amount: duesBefore } }] : [])) },
      platformSettings: { upsert: jest.fn(async () => ({ defaultCommissionPct: 20, commissionLimit: 2000, maxPartnerDiscountPct: 30 })) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const service = new CommissionService(prisma as any, {} as any, { sendPush: jest.fn() } as any, {} as any, { markCollected: jest.fn(async () => undefined) } as any);
    const result = await service.settle(row.id);
    return { result, ledger, payouts, saved: updates[0] };
  };

  it('paid online: the payout is the full share, not reduced by the discount', async () => {
    const { payouts, saved } = await run({ total: 700, discount: 300, discountSource: 'coupon', paymentMethod: 'upi', paymentStatus: 'paid' });
    expect(Number(saved.partnerShareAmount)).toBe(800);
    expect(payouts).toEqual([expect.objectContaining({ grossAmount: 1000, netAmount: 800 })]);
  });

  it('cash, discount smaller than the fee: the partner owes only what is left of the fee', async () => {
    const { ledger, payouts } = await run({ total: 900, discount: 100, discountSource: 'coupon' });
    // Collected ₹900, share ₹800: owes ₹100 instead of the ₹200 fee.
    expect(ledger).toEqual([expect.objectContaining({ type: 'commission_due', amount: 100 })]);
    expect(payouts).toEqual([]);
  });

  it('cash, discount bigger than the fee: the company owes the partner the difference', async () => {
    const { result, ledger, payouts } = await run({ total: 700, discount: 300, discountSource: 'coupon' });
    expect(ledger).toEqual([expect.objectContaining({ amount: 0 })]);
    expect(payouts).toEqual([expect.objectContaining({ netAmount: 100, grossAmount: 1000, status: 'pending' })]);
    expect(result).toEqual({ mode: 'cash', commissionDue: 0, owedToPartner: 100 });
  });

  it('cash shortfall first clears what the partner already owes', async () => {
    const { ledger, payouts } = await run({ total: 700, discount: 300, discountSource: 'coupon' }, 60);
    expect(ledger).toEqual([expect.objectContaining({ amount: -60 })]);
    expect(payouts).toEqual([expect.objectContaining({ netAmount: 40 })]);
  });

  it('uses the final price, even if the desk changed it after the job was accepted', async () => {
    const { saved } = await run({ total: 1200, discount: 0, partnerShareAmount: 800, commissionAmount: 200 });
    expect(Number(saved.partnerShareAmount)).toBe(960);
  });

  it('without a discount nothing changes: 80% to the partner, 20% owed on cash', async () => {
    const { ledger, payouts, saved } = await run({ total: 1000 });
    expect(Number(saved.partnerShareAmount)).toBe(800);
    expect(ledger).toEqual([expect.objectContaining({ amount: 200 })]);
    expect(payouts).toEqual([]);
  });
});
