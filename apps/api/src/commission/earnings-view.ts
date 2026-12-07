import type { EarningsItem, EarningsJobsPage, EarningsWeek } from '@wag/shared-types';

// Pure calculations behind the partner's Earnings screens (week chart, all-jobs list). All dates are India time
// (IST, UTC+5:30), so a job finished at 11:30 pm Sunday counts to Sunday, whatever the server's own clock says.
const IST_MS = 5.5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A finished booking as loaded from the database (money already turned into numbers). */
export interface FinishedJob {
  id: string;
  type: 'grooming' | 'walking';
  petName: string;
  packageName: string | null;
  durationMinutes: number | null;
  completedAt: Date;
  total: number;
  /** What the partner earned. Null on old rows: then it is the total minus the company's commission. */
  partnerShareAmount: number | null;
  commissionAmount: number | null;
  commissionPct: number | null;
  paymentMethod: string | null;
  companyDiscount: number;
  partnerDiscount: number;
}

const istShift = (d: Date) => new Date(d.getTime() + IST_MS);
/** "2026-12-07" for the India-time date of an instant. */
export const istDate = (d: Date) => istShift(d).toISOString().slice(0, 10);
export const istMonth = (d: Date) => istShift(d).toISOString().slice(0, 7);

/** The Monday (00:00 India time) of the week that holds `now`, moved back `weeksBack` weeks, as a UTC instant. */
export function weekStartUtc(now: Date, weeksBack: number): Date {
  const s = istShift(now);
  const dow = (s.getUTCDay() + 6) % 7; // Monday = 0
  const mondayIst = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()) - dow * DAY_MS - weeksBack * 7 * DAY_MS;
  return new Date(mondayIst - IST_MS);
}

export function yourShareOf(j: FinishedJob): number {
  return round2(j.partnerShareAmount ?? j.total - (j.commissionAmount ?? 0));
}

export function toItem(j: FinishedJob): EarningsItem {
  const mine = yourShareOf(j);
  const what = j.type === 'walking'
    ? (j.durationMinutes ? `${j.durationMinutes} min walk` : 'Walk')
    : (j.packageName || 'Grooming');
  return {
    bookingId: j.id,
    type: j.type,
    title: `${what} · ${j.petName}`,
    petName: j.petName,
    completedAt: j.completedAt.toISOString(),
    total: round2(j.total),
    yourShare: mine,
    commissionPct: j.commissionPct,
    companyShare: round2(j.total - mine),
    paymentMethod: j.paymentMethod,
    companyDiscount: round2(j.companyDiscount),
    partnerDiscount: round2(j.partnerDiscount),
  };
}

export function buildWeek(jobs: FinishedJob[], now: Date, offset: number, type: 'grooming' | 'walking'): EarningsWeek {
  const back = Math.max(0, -Math.trunc(offset));
  const start = weekStartUtc(now, back);
  const end = new Date(start.getTime() + 7 * DAY_MS);
  const inWeek = jobs.filter((j) => j.completedAt >= start && j.completedAt < end);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: istDate(new Date(start.getTime() + i * DAY_MS + 3600 * 1000)), amount: 0, jobs: 0 }));
  const typeTotals = { grooming: 0, walking: 0 };
  const chosen: FinishedJob[] = [];
  for (const j of inWeek) {
    typeTotals[j.type] += yourShareOf(j);
    if (j.type !== type) continue;
    chosen.push(j);
    const i = Math.floor((j.completedAt.getTime() - start.getTime()) / DAY_MS);
    days[i]!.amount += yourShareOf(j);
    days[i]!.jobs += 1;
  }
  const total = round2(chosen.reduce((s, j) => s + yourShareOf(j), 0));
  return {
    offset: -back,
    weekStart: days[0]!.date,
    weekEnd: days[6]!.date,
    type,
    typeTotals: { grooming: round2(typeTotals.grooming), walking: round2(typeTotals.walking) },
    total,
    jobCount: chosen.length,
    avgPerJob: chosen.length ? round2(total / chosen.length) : 0,
    days: days.map((d) => ({ ...d, amount: round2(d.amount) })),
    jobs: [...chosen].sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime()).map(toItem),
    hasEarlier: jobs.some((j) => j.completedAt < start),
  };
}

export function buildJobsPage(
  jobs: FinishedJob[],
  opts: { type?: string; month?: string; page?: number; pageSize?: number },
): EarningsJobsPage {
  const type = opts.type === 'grooming' || opts.type === 'walking' ? opts.type : 'all';
  const month = opts.month && /^\d{4}-\d{2}$/.test(opts.month) ? opts.month : null;
  const pageSize = Math.min(50, Math.max(5, Math.trunc(opts.pageSize ?? 20) || 20));
  const page = Math.max(1, Math.trunc(opts.page ?? 1) || 1);
  const ofType = jobs.filter((j) => type === 'all' || j.type === type).sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());
  const byMonth = new Map<string, { jobs: number; earned: number }>();
  for (const j of ofType) {
    const m = istMonth(j.completedAt);
    const row = byMonth.get(m) ?? { jobs: 0, earned: 0 };
    row.jobs += 1;
    row.earned += yourShareOf(j);
    byMonth.set(m, row);
  }
  const shown = month ? ofType.filter((j) => istMonth(j.completedAt) === month) : ofType;
  const slice = shown.slice((page - 1) * pageSize, page * pageSize);
  return {
    type,
    month,
    page,
    pageSize,
    hasMore: shown.length > page * pageSize,
    totalEarned: round2(ofType.reduce((s, j) => s + yourShareOf(j), 0)),
    totalJobs: ofType.length,
    since: ofType.length ? istDate(ofType[ofType.length - 1]!.completedAt) : null,
    months: [...byMonth.entries()].map(([m, v]) => ({ month: m, jobs: v.jobs, earned: round2(v.earned) })),
    items: slice.map(toItem),
  };
}
