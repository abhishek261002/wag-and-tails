import { buildCancelQuote, cancelRecordText, PARTNER_LATE_REASON, type CancelFacts } from './cancel-quote.js';
import { DEFAULT_APP_RULES } from '../wp/wp-link.js';

const R = DEFAULT_APP_RULES;
const NOW = new Date('2026-12-04T12:00:00Z');
const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const inMins = (m: number) => new Date(NOW.getTime() + m * 60_000);

const grooming = (o: Partial<CancelFacts> = {}): CancelFacts => ({
  type: 'grooming', status: 'assigned', paymentMethod: 'upi', paymentStatus: 'paid', total: 1200, couponCode: 'FIRST100',
  scheduledAt: inHours(30), firstStatus: 'pending_payment', acceptedAt: inHours(-5), ...o,
});
const walk = (o: Partial<CancelFacts> = {}): CancelFacts => ({
  type: 'walking', status: 'accepted', paymentMethod: 'cash_after_service', paymentStatus: 'pending', total: 199, couponCode: null,
  scheduledAt: inHours(5), firstStatus: 'confirmed', acceptedAt: inHours(-1), ...o,
});

describe('cancel quote: what the customer sees', () => {
  it('free online cancel: all money back, coupon back, refund note shown', () => {
    const q = buildCancelQuote(grooming(), NOW, R);
    expect(q.canCancel).toBe(true);
    expect(q.headline).toBe('Free cancellation');
    expect(q.refund).toBe(1200);
    expect(q.lines.map((l) => l.value)).toEqual(['₹1,200', '₹0', '₹1,200']);
    expect(q.notes[0]).toEqual({ ok: true, text: 'Coupon FIRST100 comes back to you' });
    expect(q.refundNote).toContain('7-10 days');
    expect(q.reasons).not.toContain(PARTNER_LATE_REASON);
  });

  it('late online cancel: ₹300 kept, ₹900 back, coupon not returned', () => {
    const q = buildCancelQuote(grooming({ scheduledAt: inHours(6) }), NOW, R);
    expect(q.outcome).toBe('fee');
    expect(q.headline).toBe('A ₹300 cancellation charge applies');
    expect(q.fee).toBe(300);
    expect(q.refund).toBe(900);
    expect(q.notes[0]).toEqual({ ok: false, text: 'Coupon FIRST100 is not returned' });
  });

  it('late cancel when paying after: ₹300 goes on the next booking, nothing to pay now', () => {
    const q = buildCancelQuote(grooming({ scheduledAt: inHours(6), paymentMethod: 'cash_after_service', paymentStatus: 'pending' }), NOW, R);
    expect(q.feeOnNextBooking).toBe(true);
    expect(q.headline).toBe('₹300 will be added to your next booking');
    expect(q.refundNote).toBeNull();
    expect(q.lines.map((l) => l.value)).toEqual(['₹300', '₹0']);
  });

  it('nobody has accepted: free at any time, even 1 hour before', () => {
    const q = buildCancelQuote(grooming({ status: 'needs_partner', scheduledAt: inHours(1) }), NOW, R);
    expect(q.outcome).toBe('free');
    expect(q.body).toContain('No groomer has accepted');
  });

  it('groomer on the way: only the team can cancel', () => {
    const q = buildCancelQuote(grooming({ status: 'partner_on_the_way', scheduledAt: inMins(-5) }), NOW, R);
    expect(q.canCancel).toBe(false);
    expect(q.outcome).toBe('contact_team');
    expect(q.headline).toBe('Your groomer is on the way');
  });

  it('groomer more than 30 minutes late: free, full refund, extra reason offered', () => {
    const q = buildCancelQuote(grooming({ scheduledAt: inMins(-35) }), NOW, R);
    expect(q.partnerLate).toBe(true);
    expect(q.canCancel).toBe(true);
    expect(q.refund).toBe(1200);
    expect(q.headline).toBe('Free cancellation, full refund');
    expect(q.reasons[0]).toBe(PARTNER_LATE_REASON);
  });

  it('a late groomer who is still on the way also lets the customer cancel free', () => {
    const q = buildCancelQuote(grooming({ status: 'partner_on_the_way', scheduledAt: inMins(-40) }), NOW, R);
    expect(q.partnerLate).toBe(true);
    expect(q.canCancel).toBe(true);
  });

  it('Walk Now: free for 30 minutes after accepting, then ₹50 on the next walk', () => {
    const free = buildCancelQuote(walk({ firstStatus: 'searching_partner', scheduledAt: inMins(-10), acceptedAt: inMins(-10) }), NOW, R);
    expect(free.outcome).toBe('free');
    const fee = buildCancelQuote(walk({ firstStatus: 'searching_partner', scheduledAt: inMins(-50), acceptedAt: inMins(-45) }), NOW, R);
    expect(fee.fee).toBe(50);
    expect(fee.headline).toBe('₹50 will be added to your next walk');
    expect(fee.partnerLate).toBe(false);
  });

  it('a walk for later is free until the walker sets off, then team only', () => {
    expect(buildCancelQuote(walk(), NOW, R).outcome).toBe('free');
    const q = buildCancelQuote(walk({ status: 'partner_on_the_way' }), NOW, R);
    expect(q.canCancel).toBe(false);
    expect(q.headline).toBe('Your walker is on the way');
  });

  it('rescheduling: free more than 3 hours before, the team after', () => {
    expect(buildCancelQuote(grooming({ scheduledAt: inHours(4) }), NOW, R).reschedule.outcome).toBe('free');
    const q = buildCancelQuote(grooming({ scheduledAt: inHours(2) }), NOW, R);
    expect(q.reschedule.outcome).toBe('team_decides');
    expect(q.rescheduleBody).toContain('less than 3 hours');
  });

  it('writes one plain line for the booking record and the desk', () => {
    const late = buildCancelQuote(grooming({ scheduledAt: inHours(6) }), NOW, R);
    expect(cancelRecordText(late, 'Plans changed')).toBe('Cancelled by customer: Plans changed. Charge ₹300 kept, refund ₹900 to approve.');
    expect(cancelRecordText(buildCancelQuote(grooming(), NOW, R), 'Price')).toBe('Cancelled by customer: Price. Free, refund ₹1,200 to approve.');
  });
});
