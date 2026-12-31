import { canSetOff, walkNowOpen } from './scheduling.js';
import { isOnDuty, hoursSummary } from '../partners/working-hours.js';

const ist = (d: string, t: string) => new Date(`${d}T${t}:00+05:30`);

describe('walk now', () => {
  it.each([['05:59', false], ['06:00', true], ['10:00', true], ['10:01', false], ['15:59', false], ['16:00', true], ['20:00', true], ['20:01', false], ['00:30', false]])('at %s: %s', (t, open) => {
    expect(walkNowOpen(ist('2027-01-04', t))).toBe(open);
  });
});

describe('setting off', () => {
  const at = ist('2027-01-04', '09:00');
  it('is refused the day before, even at 11:59 pm', () => expect(canSetOff(at, ist('2027-01-03', '23:59'))).toBe(false));
  it('is allowed from midnight on the day, and later if the job is late', () => {
    expect(canSetOff(at, ist('2027-01-04', '00:00'))).toBe(true);
    expect(canSetOff(at, ist('2027-01-05', '09:00'))).toBe(true);
  });
  it('is allowed when a job has no time', () => expect(canSetOff(null)).toBe(true));
});

describe('hours of a walker who never saved any', () => {
  it('cover every walk time, including the last one at 8 pm', () => {
    expect(isOnDuty([], ist('2027-01-04', '06:00'), true)).toBe(true);
    expect(isOnDuty([], ist('2027-01-04', '20:00'), true)).toBe(true);
    expect(isOnDuty([], ist('2027-01-04', '20:01'), true)).toBe(false);
    expect(hoursSummary([], true)).toBe('Every day 6:00 am – 8:00 pm');
  });
  it('stay 9 to 7 for groomers', () => expect(isOnDuty([], ist('2027-01-04', '08:00'))).toBe(false));
});
