import { WrongTries } from './wrong-tries.js';

describe('WrongTries', () => {
  let t = 0;
  const make = () => new WrongTries(3, 600_000, () => t);
  it('allows a few mistakes, then makes the person wait, then starts afresh', () => {
    const w = make();
    w.wrong('a'); w.wrong('a');
    expect(w.waitMinutes('a')).toBe(0);
    w.wrong('a');
    expect(w.waitMinutes('a')).toBe(10);
    t += 599_000;
    expect(w.waitMinutes('a')).toBe(1);
    t += 2_000;
    expect(w.waitMinutes('a')).toBe(0);
  });
  it('keeps bookings apart and forgets mistakes after the right code', () => {
    const w = make();
    w.wrong('a'); w.wrong('a'); w.right('a'); w.wrong('a');
    expect(w.waitMinutes('a')).toBe(0);
    w.wrong('b'); w.wrong('b'); w.wrong('b');
    expect(w.waitMinutes('b')).toBe(10);
    expect(w.waitMinutes('a')).toBe(0);
  });
});
