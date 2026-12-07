import { buildJobsPage, buildWeek, istDate, weekStartUtc, type FinishedJob } from './earnings-view';

const ist = (date: string, hm: string) => new Date(`${date}T${hm}:00+05:30`);
let n = 0;
const job = (over: Partial<FinishedJob> & { at: Date }): FinishedJob => ({
  id: `b${++n}`, type: 'grooming', petName: 'Bruno', packageName: 'Standard Package', durationMinutes: null,
  completedAt: over.at, total: 1000, partnerShareAmount: 800, commissionAmount: 200, commissionPct: 20,
  paymentMethod: 'online', companyDiscount: 0, partnerDiscount: 0, ...over,
});
// "Now" is Wednesday 9 Dec 2026, 3 pm India time. Its week is Mon 7 to Sun 13 Dec.
const NOW = ist('2026-12-09', '15:00');

describe('earnings weeks', () => {
  it('starts the week on Monday at midnight India time', () => {
    expect(weekStartUtc(NOW, 0).toISOString()).toBe(ist('2026-12-07', '00:00').toISOString());
    expect(weekStartUtc(NOW, 1).toISOString()).toBe(ist('2026-11-30', '00:00').toISOString());
    // Sunday late evening still belongs to the week that began the Monday before.
    expect(weekStartUtc(ist('2026-12-13', '23:30'), 0).toISOString()).toBe(ist('2026-12-07', '00:00').toISOString());
    expect(weekStartUtc(ist('2026-12-14', '00:10'), 0).toISOString()).toBe(ist('2026-12-14', '00:00').toISOString());
  });

  it('puts each job on its India-time day and adds up the partner\'s share', () => {
    const jobs = [
      job({ at: ist('2026-12-07', '10:00') }),
      job({ at: ist('2026-12-07', '23:50'), partnerShareAmount: 500 }),
      job({ at: ist('2026-12-09', '11:00'), partnerShareAmount: null, commissionAmount: 300 }), // 1000 - 300
      job({ at: ist('2026-11-30', '10:00') }), // last week
    ];
    const w = buildWeek(jobs, NOW, 0, 'grooming');
    expect(w.weekStart).toBe('2026-12-07');
    expect(w.weekEnd).toBe('2026-12-13');
    expect(w.days.map((d) => d.amount)).toEqual([1300, 0, 700, 0, 0, 0, 0]);
    expect(w.days.map((d) => d.jobs)).toEqual([2, 0, 1, 0, 0, 0, 0]);
    expect(w.total).toBe(2000);
    expect(w.jobCount).toBe(3);
    expect(w.avgPerJob).toBe(666.67);
    expect(w.hasEarlier).toBe(true);
    expect(w.jobs.map((j) => j.yourShare)).toEqual([700, 500, 800]);
  });

  it('goes back a week and says when there is nothing earlier', () => {
    const jobs = [job({ at: ist('2026-11-30', '10:00') }), job({ at: ist('2026-11-29', '23:00') })];
    const last = buildWeek(jobs, NOW, -1, 'grooming');
    expect(last.weekStart).toBe('2026-11-30');
    expect(last.total).toBe(800);
    expect(last.hasEarlier).toBe(true);
    expect(buildWeek(jobs, NOW, -2, 'grooming').hasEarlier).toBe(false);
    expect(buildWeek(jobs, NOW, 0, 'grooming').total).toBe(0);
  });

  it('keeps grooming and walking apart but reports both totals for the tabs', () => {
    const jobs = [
      job({ at: ist('2026-12-08', '10:00') }),
      job({ at: ist('2026-12-08', '12:00'), type: 'walking', packageName: null, durationMinutes: 30, partnerShareAmount: 210, total: 250, commissionAmount: 40 }),
    ];
    const g = buildWeek(jobs, NOW, 0, 'grooming');
    const w = buildWeek(jobs, NOW, 0, 'walking');
    expect(g.total).toBe(800);
    expect(w.total).toBe(210);
    expect(g.typeTotals).toEqual({ grooming: 800, walking: 210 });
    expect(w.jobs[0]!.title).toBe('30 min walk · Bruno');
    expect(g.jobs[0]!.title).toBe('Standard Package · Bruno');
    expect(g.jobs[0]!.companyShare).toBe(200);
  });
});

describe('all jobs list', () => {
  const jobs = Array.from({ length: 12 }, (_, i) => job({ at: ist(i < 4 ? '2026-12-03' : '2026-11-10', `${10 + (i % 4)}:00`) }));
  jobs.push(job({ at: ist('2026-11-11', '09:00'), type: 'walking', durationMinutes: 60, packageName: null, partnerShareAmount: 250, total: 300 }));

  it('lists newest first with totals and a line per month', () => {
    const p = buildJobsPage(jobs, { pageSize: 5 });
    expect(p.totalJobs).toBe(13);
    expect(p.items).toHaveLength(5);
    expect(p.hasMore).toBe(true);
    expect(p.months.map((m) => m.month)).toEqual(['2026-12', '2026-11']);
    expect(p.months[0]).toEqual({ month: '2026-12', jobs: 4, earned: 3200 });
    expect(p.since).toBe('2026-11-10');
    expect(p.totalEarned).toBe(12 * 800 + 250);
    expect(p.items[0]!.completedAt! >= p.items[4]!.completedAt!).toBe(true);
  });

  it('filters by kind and by month, and pages', () => {
    const walks = buildJobsPage(jobs, { type: 'walking' });
    expect(walks.items).toHaveLength(1);
    expect(walks.totalEarned).toBe(250);
    // November has 9 jobs (8 grooming and 1 walk): a page of 5, then a page of 4.
    const nov1 = buildJobsPage(jobs, { month: '2026-11', pageSize: 5, page: 1 });
    expect(nov1.items).toHaveLength(5);
    expect(nov1.hasMore).toBe(true);
    const nov2 = buildJobsPage(jobs, { month: '2026-11', pageSize: 5, page: 2 });
    expect(nov2.items).toHaveLength(4);
    expect(nov2.hasMore).toBe(false);
    expect(buildJobsPage(jobs, { month: 'junk' }).month).toBeNull();
  });

  it('copes with a partner who has no finished jobs', () => {
    const p = buildJobsPage([], {});
    expect(p).toMatchObject({ totalJobs: 0, totalEarned: 0, since: null, items: [], months: [], hasMore: false });
    expect(istDate(ist('2026-12-09', '00:05'))).toBe('2026-12-09');
  });
});
