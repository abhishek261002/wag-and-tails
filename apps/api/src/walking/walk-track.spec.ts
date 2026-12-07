import { metersBetween, nextStep, thin, MIN_STEP_M } from './walk-track';

// Around Indiranagar, Bengaluru. 0.0001° of latitude is about 11 m.
const at = (lat: number, lng: number, s: number) => ({ lat, lng, at: s * 1000 });

describe('walk track', () => {
  it('measures distance on the ground', () => {
    expect(metersBetween({ lat: 12.97, lng: 77.64 }, { lat: 12.971, lng: 77.64 })).toBeCloseTo(111.2, 0);
    expect(metersBetween({ lat: 12.97, lng: 77.64 }, { lat: 12.97, lng: 77.64 })).toBe(0);
  });

  it('keeps the first fix, then counts real steps', () => {
    expect(nextStep(null, at(12.97, 77.64, 0))).toEqual({ keep: true, meters: 0 });
    const step = nextStep(at(12.97, 77.64, 0), at(12.9701, 77.64, 8)); // ~11 m in 8 s: walking pace
    expect(step.keep).toBe(true);
    expect(step.meters).toBeGreaterThan(10);
    expect(step.meters).toBeLessThan(12);
  });

  it('ignores GPS wobble while standing still', () => {
    const wobble = nextStep(at(12.97, 77.64, 0), at(12.97002, 77.64001, 8)); // ~2.5 m
    expect(wobble).toEqual({ keep: false, meters: 0 });
    expect(MIN_STEP_M).toBeGreaterThan(2.5);
  });

  it('drops a jump no walker could make', () => {
    // ~1.1 km in 8 s
    expect(nextStep(at(12.97, 77.64, 0), at(12.98, 77.64, 8))).toEqual({ keep: false, meters: 0 });
    // the same 1.1 km over 15 minutes is fine (the app was closed for a while)
    expect(nextStep(at(12.97, 77.64, 0), at(12.98, 77.64, 900)).keep).toBe(true);
  });

  it('a 30 minute walk adds up to about its real length', () => {
    let last: ReturnType<typeof at> | null = null;
    let total = 0;
    // 225 fixes, 8 s apart, walking north at 1.3 m/s with ±1.5 m sideways noise
    for (let i = 0; i < 225; i++) {
      const noise = ((i * 7919) % 31) / 31 - 0.5; // deterministic wobble
      const p = at(12.97 + (i * 1.3 * 8) / 111_200, 77.64 + (noise * 3) / 108_400, i * 8);
      const s = nextStep(last, p);
      if (s.keep) { total += s.meters; last = p; }
    }
    const real = 224 * 1.3 * 8; // 2,330 m
    expect(total).toBeGreaterThan(real * 0.97);
    expect(total).toBeLessThan(real * 1.06);
  });

  it('thins a long path but keeps both ends', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => i);
    const t = thin(pts, 400);
    expect(t).toHaveLength(400);
    expect(t[0]).toBe(0);
    expect(t[399]).toBe(999);
    expect(thin([1, 2, 3], 400)).toEqual([1, 2, 3]);
  });
});
