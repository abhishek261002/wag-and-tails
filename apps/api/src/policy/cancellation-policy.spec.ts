import { DEFAULT_APP_RULES, setAppRules } from '../wp/wp-link.js';
import {
  stageOf, customerCancel, reschedule, customerUnavailable, serviceStopped, partnerWithdraw, PARTNER_WITHDRAW_REASONS, PARTNER_STOP_REASONS, NO_PENALTY_WITHDRAW_REASONS, partnerLate, cancelledByUs,
  noPartnerPlan, mustPayOnline, canWaive, refundTimingText, cancelOrder, codAllowed, REFUND_RULES,
} from './cancellation-policy.js';

// Penalties are off by default until the client confirms the amount; the tests check the rules with the planned ₹200.
const R = { ...DEFAULT_APP_RULES, partnerPenalty: 200 };
// Saturday 10:00 appointment, used in the plan's examples.
const appt = new Date('2026-12-05T10:00:00+05:30');
const before = (hours: number) => new Date(appt.getTime() - hours * 3_600_000);

describe('rules from the plugin', () => {
  afterEach(() => setAppRules(null));

  it('default to the client answers', () => {
    expect(R.freeCancelHours).toBe(12);
    expect(R.lateCancelFee).toBe(300);
    expect(R.rescheduleHours).toBe(3);
    expect(R.noShowMins).toBe(20);
    expect(R.walkNowSearchMins).toBe(15);
  });

  it('are kept inside their limits and fall back when missing', () => {
    setAppRules({ freeCancelHours: 500, lateCancelFee: -5, noShowRefundPct: 150 } as any);
    const r = require('../wp/wp-link.js').appRules();
    expect(r.freeCancelHours).toBe(72);
    expect(r.lateCancelFee).toBe(0);
    expect(r.noShowRefundPct).toBe(100);
    expect(r.partnerPenalty).toBe(0); // not sent: the default (penalties are off until the client confirms)
  });
});

describe('stageOf', () => {
  it('groups the booking statuses', () => {
    expect(['draft', 'pending_payment', 'confirmed', 'needs_partner', 'searching_partner'].map(stageOf)).toEqual(Array(5).fill('no_partner'));
    expect(stageOf('assigned')).toBe('accepted');
    expect(stageOf('accepted')).toBe('accepted');
    expect(stageOf('partner_on_the_way')).toBe('travelling');
    expect(stageOf('arrived')).toBe('arrived');
  });
});

describe('A. grooming: the customer cancels', () => {
  const g = (over: object) => customerCancel({ service: 'grooming', mode: 'online', paid: 1200, stage: 'accepted', scheduledAt: appt, now: before(14), ...over } as any, R);

  it('A1: free 14 hours before, everything back', () => {
    const d = g({});
    expect(d).toMatchObject({ outcome: 'free', fee: 0, refund: 1200, couponBack: true, pointsBack: true, partnerPay: 0, countsAsLate: false });
  });
  it('A1: exactly 12 hours before is still free', () => {
    expect(g({ now: before(12) }).outcome).toBe('free');
  });
  it('A2: 11 hours before, paid online: keeps 300, refunds 900, no coupon or points, partner gets 300', () => {
    const d = g({ now: before(11) });
    expect(d).toMatchObject({ outcome: 'fee', fee: 300, refund: 900, couponBack: false, pointsBack: false, partnerPay: 300, countsAsLate: true, feeOnNextBooking: false });
  });
  it('A3: 11 hours before, pay after service: 300 goes on the next booking, partner paid when collected', () => {
    const d = g({ now: before(11), mode: 'after', paid: 0 });
    expect(d).toMatchObject({ outcome: 'fee', fee: 300, refund: 0, feeOnNextBooking: true, partnerPay: 300, partnerPayWhenCollected: true, countsAsLate: true });
  });
  it('C5: never keeps more than was paid', () => {
    const d = g({ now: before(5), paid: 200 });
    expect(d).toMatchObject({ fee: 200, refund: 0, partnerPay: 200 });
  });
  it('A5: groomer travelling: only through the team', () => {
    expect(g({ stage: 'travelling', now: before(0.5) }).outcome).toBe('contact_team');
  });
  it('A5: groomer arrived: only through the team', () => {
    expect(g({ stage: 'arrived', now: appt }).outcome).toBe('contact_team');
  });
  it('A6: nobody accepted: free at any time, even 10 minutes before, full refund', () => {
    const d = g({ stage: 'no_partner', now: before(0.15) });
    expect(d).toMatchObject({ outcome: 'free', refund: 1200, couponBack: true, pointsBack: true, countsAsLate: false });
  });
  it('a service already running cannot be cancelled', () => {
    expect(g({ stage: 'in_progress' }).outcome).toBe('not_allowed');
  });
  it('a booking with no time yet is free', () => {
    expect(g({ scheduledAt: null }).outcome).toBe('free');
  });
  it('uses the number set in the plugin', () => {
    const d = customerCancel({ service: 'grooming', mode: 'online', paid: 1000, stage: 'accepted', scheduledAt: appt, now: before(20) }, { ...R, freeCancelHours: 24, lateCancelFee: 100 });
    expect(d).toMatchObject({ fee: 100, refund: 900 });
  });
});

describe('B. walks: the customer cancels', () => {
  const w = (over: object) => customerCancel({ service: 'walking', mode: 'after', paid: 0, stage: 'accepted', scheduledAt: appt, now: before(2), ...over } as any, R);
  const acceptedAt = new Date('2026-12-02T17:00:00+05:30');
  const at = (mins: number) => new Date(acceptedAt.getTime() + mins * 60_000);

  it('B1: Walk Now before a walker accepts is free', () => {
    expect(w({ walkKind: 'now', stage: 'no_partner' })).toMatchObject({ outcome: 'free', fee: 0 });
  });
  it('B2: Walk Now, 20 minutes after acceptance: free', () => {
    expect(w({ walkKind: 'now', acceptedAt, now: at(20) })).toMatchObject({ outcome: 'free', fee: 0 });
  });
  it('B2: Walk Now, 40 minutes after acceptance: 50 on the next booking, walker paid the 50', () => {
    expect(w({ walkKind: 'now', acceptedAt, now: at(40) })).toMatchObject({ outcome: 'fee', fee: 50, feeOnNextBooking: true, partnerPay: 50, partnerPayWhenCollected: true });
  });
  it('B2: Walk Now still follows the 30-minute rule while the walker travels', () => {
    expect(w({ walkKind: 'now', stage: 'travelling', acceptedAt, now: at(10) }).outcome).toBe('free');
  });
  it('B3: later walk before the walker travels: free', () => {
    expect(w({ walkKind: 'later', stage: 'accepted', now: before(0.3) })).toMatchObject({ outcome: 'free', fee: 0 });
  });
  it('B3: later walk, walker on the way: call the team', () => {
    expect(w({ walkKind: 'later', stage: 'travelling' }).outcome).toBe('contact_team');
  });
  it('B4: walker has arrived: team applies 200', () => {
    expect(w({ walkKind: 'later', stage: 'arrived' })).toMatchObject({ outcome: 'contact_team', fee: 200, partnerPay: 200 });
  });
});

describe('C. rescheduling', () => {
  it('C1: 3.5 hours before: free', () => {
    expect(reschedule({ scheduledAt: appt, now: before(3.5), stage: 'accepted' }).outcome).toBe('free');
  });
  it('C1: 2 hours before: the team decides', () => {
    expect(reschedule({ scheduledAt: appt, now: before(2), stage: 'accepted' }).outcome).toBe('team_decides');
  });
  it('C2: no limit on how many times (nothing counts moves)', () => {
    for (let n = 0; n < 5; n++) expect(reschedule({ scheduledAt: appt, now: before(30), stage: 'accepted' }).outcome).toBe('free');
  });
  it('not possible once the partner has started travelling', () => {
    expect(reschedule({ scheduledAt: appt, now: before(1), stage: 'travelling' }).outcome).toBe('not_allowed');
  });
  it('C4: the charge follows the new time', () => {
    // Moved from Saturday to Wednesday, then cancelled well before Wednesday: free.
    const wed = new Date('2026-12-09T10:00:00+05:30');
    const d = customerCancel({ service: 'grooming', mode: 'online', paid: 1200, stage: 'accepted', scheduledAt: wed, now: new Date('2026-12-07T10:00:00+05:30') }, R);
    expect(d.outcome).toBe('free');
  });
});

describe('D. customer unavailable or service stopped', () => {
  it('D3: paid online: 50% refunded, partner gets 300', () => {
    expect(customerUnavailable({ service: 'grooming', mode: 'online', paid: 1200 }, R)).toMatchObject({ refund: 600, fee: 600, partnerPay: 300, couponBack: false, pointsBack: false, countsAsLate: true });
  });
  it('D4: pays after service: 350 visit fee on the next booking', () => {
    expect(customerUnavailable({ service: 'grooming', mode: 'after', paid: 0 }, R)).toMatchObject({ fee: 350, feeOnNextBooking: true, partnerPay: 300, partnerPayWhenCollected: true });
  });
  it('C3: walks use the 200 walker-arrived fee, and the walker gets all of it', () => {
    expect(customerUnavailable({ service: 'walking', mode: 'after', paid: 0 }, R)).toMatchObject({ fee: 200, partnerPay: 200 });
  });
  it('D5: unsafe pet: nothing to pay, full refund, partner not paid', () => {
    expect(serviceStopped({ kind: 'unsafe_pet', mode: 'online', paid: 1200, total: 1200 })).toMatchObject({ outcome: 'free', fee: 0, refund: 1200, partnerPay: 0, couponBack: true });
  });
  it('D6: pet unwell: no charge', () => {
    expect(serviceStopped({ kind: 'pet_unwell', mode: 'after', paid: 0, total: 1200 })).toMatchObject({ outcome: 'free', fee: 0, partnerPay: 0 });
  });
  it('D7: customer stops partway: pays for work done (500 of 1200)', () => {
    expect(serviceStopped({ kind: 'customer_request', mode: 'online', paid: 1200, total: 1200, workDone: 500 })).toMatchObject({ fee: 500, refund: 700, partnerPay: 500 });
  });
  it('D7: work done is never more than the total', () => {
    expect(serviceStopped({ kind: 'customer_request', mode: 'after', paid: 0, total: 1200, workDone: 5000 }).fee).toBe(1200);
  });
});

describe('E. partner withdraws or is late', () => {
  const w = (hoursBefore: number, reason = 'vehicle_breakdown', recent = 0) => partnerWithdraw({ scheduledAt: appt, now: before(hoursBefore), reason, recentWithdrawals: recent }, R);
  it('E1: 6 hours before: in the app, no penalty', () => {
    expect(w(6)).toMatchObject({ how: 'in_app', penalty: 0, next: 'ask_customer' });
  });
  it('E1/E2: 2 hours before: call the team, 200 penalty', () => {
    expect(w(2)).toMatchObject({ how: 'call_team', penalty: 200 });
  });
  it('E3: unsafe pet or premises: no penalty even when late', () => {
    expect(w(1, 'unsafe_pet_or_premises').penalty).toBe(0);
  });
  it('C6: the third withdrawal in 30 days is penalised even when early', () => {
    expect(w(24, 'illness', 1).penalty).toBe(0);
    expect(w(24, 'illness', 2).penalty).toBe(200);
  });
  it('E6: 20 minutes late: not yet; 30 minutes late: free cancel with full refund and replacement coupon', () => {
    expect(partnerLate({ scheduledAt: appt, now: new Date(appt.getTime() + 20 * 60_000), paid: 1200, arrived: false }, R).available).toBe(false);
    const d = partnerLate({ scheduledAt: appt, now: new Date(appt.getTime() + 30 * 60_000), paid: 1200, arrived: false }, R);
    expect(d).toMatchObject({ available: true, outcome: 'free', refund: 1200, couponBack: true, couponReplacementIfExpired: true, pointsBack: true });
  });
  it('E6: not available once the partner has arrived', () => {
    expect(partnerLate({ scheduledAt: appt, now: new Date(appt.getTime() + 60 * 60_000), paid: 0, arrived: true }, R).available).toBe(false);
  });
  it('E5: cancelled by us: full refund, everything back, replacement coupon if expired', () => {
    expect(cancelledByUs(1200)).toMatchObject({ refund: 1200, couponBack: true, couponReplacementIfExpired: true, pointsBack: true, partnerPay: 0 });
  });
});

describe('F. nobody accepts', () => {
  const created = new Date('2026-12-02T17:00:00+05:30');
  const walk = new Date('2026-12-05T18:00:00+05:30');
  it('F1: Walk Now closes after 15 minutes', () => {
    const p = noPartnerPlan({ service: 'walking', walkKind: 'now', createdAt: created, scheduledAt: null }, R);
    expect(p.closeAt).toEqual(new Date(created.getTime() + 15 * 60_000));
    expect(p.atEnd).toBe('close_and_tell_customer');
  });
  it('F3/F4: later walk at 18:00: warn at 15:00, close at 17:00', () => {
    const p = noPartnerPlan({ service: 'walking', walkKind: 'later', createdAt: created, scheduledAt: walk }, R);
    expect(p.warnAt).toEqual(new Date('2026-12-05T15:00:00+05:30'));
    expect(p.closeAt).toEqual(new Date('2026-12-05T17:00:00+05:30'));
  });
  it('F5/F6: grooming at 10:00: warn at 06:00, the team calls at 10:00, never closes by itself', () => {
    const p = noPartnerPlan({ service: 'grooming', createdAt: created, scheduledAt: appt }, R);
    expect(p.warnAt).toEqual(new Date('2026-12-05T06:00:00+05:30'));
    expect(p.closeAt).toBeNull();
    expect(p.atEnd).toBe('team_calls_customer');
    expect(p.deskCallAt).toEqual(appt);
  });
});

describe('1.7 repeated late cancellations', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  it('A7: three in 90 days: online payment required', () => {
    expect(mustPayOnline([days(5), days(40), days(80)], now, R)).toBe(true);
  });
  it('two is not enough', () => {
    expect(mustPayOnline([days(5), days(40)], now, R)).toBe(false);
  });
  it('old ones do not count', () => {
    expect(mustPayOnline([days(5), days(40), days(100)], now, R)).toBe(false);
  });
});

describe('G, H, K. waivers, refunds and store', () => {
  it('G2/G3: owner, manager and desk can waive; others cannot; no proof needed', () => {
    expect(canWaive('owner', 'pet_illness_or_death')).toEqual({ allowed: true, proofRequired: false });
    expect(canWaive('booking_desk')).toEqual({ allowed: true, proofRequired: false });
    expect(canWaive('partner').allowed).toBe(false);
    expect(canWaive('owner', 'bad_mood').allowed).toBe(false);
  });
  it('H3: refund timing text', () => {
    expect(refundTimingText(R)).toBe('Payment will be credited to the original payment method within 7-10 days.');
    expect(refundTimingText({ ...R, refundDaysMin: 5, refundDaysMax: 5 })).toBe('Payment will be credited to the original payment method within 5 days.');
  });
  it('H1/H2/H4/H5: original method, team approves, nothing deducted, cash refunds by UPI', () => {
    expect(REFUND_RULES).toEqual({ destination: 'original_payment_method', needsApproval: true, deductProcessingCharge: false, cashRefundVia: 'upi' });
  });
  it('K1: a packed order can be cancelled and the refund waits for approval', () => {
    expect(cancelOrder({ status: 'packed', paidOnline: true, paid: 800 })).toMatchObject({ allowed: true, refund: 800, needsApproval: true, wholeOrderOnly: true });
  });
  it('K1: cash on delivery order: allowed, nothing to refund', () => {
    expect(cancelOrder({ status: 'placed', paidOnline: false, paid: 0 })).toMatchObject({ allowed: true, refund: 0, needsApproval: false });
  });
  it('K1: out for delivery cannot be cancelled', () => {
    expect(cancelOrder({ status: 'out_for_delivery', paidOnline: true, paid: 800 }).allowed).toBe(false);
  });
  it('K5: cash on delivery is switched off after 2 refusals', () => {
    expect(codAllowed(1, R)).toBe(true);
    expect(codAllowed(2, R)).toBe(false);
  });
});

describe('partner-side lists and stopped jobs paid after service', () => {
  it('a stopped job paid after service puts the work done on the next booking', () => {
    const d = serviceStopped({ kind: 'customer_request', mode: 'after', paid: 0, total: 1200, workDone: 500 });
    expect(d).toMatchObject({ fee: 500, feeOnNextBooking: true, partnerPay: 500, partnerPayWhenCollected: true });
  });
  it('only "unsafe pet or premises" is listed as a no-penalty reason, and every listed reason exists', () => {
    expect(NO_PENALTY_WITHDRAW_REASONS).toEqual(['unsafe_pet_or_premises']);
    expect(PARTNER_WITHDRAW_REASONS.map((r) => r.code)).toEqual(['unsafe_pet_or_premises', 'unwell', 'vehicle_breakdown', 'emergency', 'other']);
    expect(PARTNER_STOP_REASONS.map((r) => r.code)).toEqual(['unsafe_pet', 'pet_unwell', 'customer_request']);
  });
});
