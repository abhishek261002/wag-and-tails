import { clock, nextFree, spanOf, tooClose } from './partner-schedule.js';
import { hitsWalkBlock } from '../wp/walk-blocks.js';
import { buildCancelQuote, type CancelFacts } from '../policy/cancel-quote.js';
import { DEFAULT_APP_RULES } from '../wp/wp-link.js';

const at = (hm: string) => new Date(`2027-01-05T${hm}:00+05:30`);
const job = (hm: string, minutes: number) => spanOf({ type: 'grooming', scheduledAt: at(hm), durationMinutes: minutes }, at('08:00'));

describe('one partner, one place at a time', () => {
  it("the client's example: 1:00 to 1:30, next customer only after the travel time", () => {
    const first = job('13:00', 30);
    expect(tooClose(first, job('13:30', 30), 45)).toBe(true);
    expect(tooClose(first, job('14:14', 30), 45)).toBe(true);
    expect(tooClose(first, job('14:15', 30), 45)).toBe(false); // exactly 45 minutes later is fine
    expect(tooClose(first, job('14:00', 30), 30)).toBe(false); // Kanpur, Lucknow, Indore
    expect(tooClose(first, job('12:00', 30), 45)).toBe(true); // travel before it counts too
    expect(clock(nextFree([first], job('13:30', 30), 45))).toBe('2:15 pm');
  });
  it('the next free time skips over every job that is in the way', () => {
    expect(clock(nextFree([job('15:00', 60), job('13:00', 30)], job('13:30', 60), 45))).toBe('4:45 pm');
  });
  it('length: the booking, then the package, then an hour; a walk wanted now starts now', () => {
    const now = at('10:00');
    expect((job('13:00', 90).end - job('13:00', 90).start) / 60000).toBe(90);
    const p = spanOf({ type: 'grooming', scheduledAt: at('13:00'), package: { durationMinutes: 120 } }, now);
    expect((p.end - p.start) / 60000).toBe(120);
    expect(spanOf({ type: 'walking', status: 'searching_partner', scheduledAt: at('09:50'), durationMinutes: 30 }, now).start).toBe(now.getTime());
    expect(spanOf({ type: 'grooming', status: 'in_progress', scheduledAt: at('08:00') }, now).end).toBe(now.getTime()); // running over
  });
});

describe('walk times locked by the admin', () => {
  const b = [{ city: 'lucknow', from: '2027-01-05', to: '2027-01-05', start: '13:00', end: '13:30' }];
  it('only that city, day and time', () => {
    expect(hitsWalkBlock(b, 'lucknow', at('13:00'), 30)).toBe(true);
    expect(hitsWalkBlock(b, 'lucknow', at('12:45'), 30)).toBe(true);
    expect(hitsWalkBlock(b, 'lucknow', at('12:30'), 30)).toBe(false);
    expect(hitsWalkBlock(b, 'lucknow', at('13:30'), 30)).toBe(false);
    expect(hitsWalkBlock(b, 'kanpur', at('13:00'), 30)).toBe(false);
    expect(hitsWalkBlock([{ ...b[0]!, city: 'all', start: '', end: '' }], 'kanpur', at('09:00'), 30)).toBe(true);
    expect(hitsWalkBlock(undefined, 'lucknow', at('13:00'), 30)).toBe(false);
  });
});

describe('late cancel with one of our own groomers (WhatsApp)', () => {
  const now = at('08:00');
  const f = (o: Partial<CancelFacts>): CancelFacts => ({
    type: 'grooming', status: 'needs_partner', paymentMethod: 'cash_after_service', paymentStatus: 'pending', total: 900, couponCode: null,
    scheduledAt: at('13:00'), firstStatus: 'needs_partner', acceptedAt: null, ...o,
  });
  it('costs the same as with an app partner; free when nobody has it or it is early', () => {
    expect(buildCancelQuote(f({ deskGroomer: true }), now, DEFAULT_APP_RULES)).toMatchObject({ outcome: 'fee', fee: 300, feeOnNextBooking: true });
    expect(buildCancelQuote(f({}), now, DEFAULT_APP_RULES)).toMatchObject({ outcome: 'free', fee: 0 });
    expect(buildCancelQuote(f({ deskGroomer: true, scheduledAt: new Date(now.getTime() + 20 * 3600_000) }), now, DEFAULT_APP_RULES)).toMatchObject({ outcome: 'free' });
  });
  it('after the start time the team decides, not the app', () => {
    expect(buildCancelQuote(f({ deskGroomer: true }), at('14:00'), DEFAULT_APP_RULES)).toMatchObject({ outcome: 'contact_team', canCancel: false, partnerLate: false });
  });
});
