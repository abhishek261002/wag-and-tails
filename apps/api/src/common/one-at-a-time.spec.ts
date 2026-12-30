import { oneAtATime } from './one-at-a-time';

describe('oneAtATime', () => {
  it('runs the same person in order and different people side by side', async () => {
    const log: string[] = [];
    const job = (n: string, ms: number) => async () => { log.push(`${n} start`); await new Promise((r) => setTimeout(r, ms)); log.push(`${n} end`); return n; };
    const out = await Promise.all([oneAtATime('a', job('a1', 30)), oneAtATime('a', job('a2', 1)), oneAtATime('b', job('b1', 1))]);
    expect(out).toEqual(['a1', 'a2', 'b1']);
    expect(log.indexOf('a2 start')).toBeGreaterThan(log.indexOf('a1 end'));
    expect(log.indexOf('b1 end')).toBeLessThan(log.indexOf('a1 end'));
  });
  it('a failure does not block the next one', async () => {
    const bad = oneAtATime('c', async () => { throw new Error('no'); });
    const good = oneAtATime('c', async () => 1);
    await expect(bad).rejects.toThrow('no');
    await expect(good).resolves.toBe(1);
  });
});
