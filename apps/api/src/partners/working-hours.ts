// Partners' working hours (Partners app > Account > Working hours).
//
// What they control: who is RUNG about a job (push + incoming-job popup). They never hide a job from the Open jobs list
// and never limit what customers can book (the website's calendar decides that), so a job nobody is on duty for can still
// be claimed from the list and otherwise goes through the usual "needs a partner" flow to the desk.
//
// A partner who has never saved hours is treated as working every day, 9:00 am – 7:00 pm, or 6:00 am – 8:00 pm for walkers
// (when walks run): exactly what the app's Working hours screen shows them until they change it.
import type { PrismaClient } from '@prisma/client';
import { dateToIst } from '../wp/wp-link.js';

export const DEFAULT_START = '09:00';
export const DEFAULT_END = '19:00';
export const WALKER_START = '06:00';
export const WALKER_END = '20:00';
/** The latest end the app lets a partner choose. The last walk starts then, so it counts as inside their hours. */
const LATEST_END = 20 * 60;
/** Same order as Date#getUTCDay (Sunday first). */
export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type DayKey = (typeof DAY_KEYS)[number];
export interface HoursRow { day: string; startTime: string; endTime: string }
export type Week = Record<DayKey, { start: string; end: string } | null>;

const toMin = (hm: string): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

/** The week as the partner set it. No saved rows means the default window on every day. */
export function weekOf(rows: HoursRow[] | null | undefined, walker = false): Week {
  const week = Object.fromEntries(DAY_KEYS.map((d) => [d, null])) as Week;
  if (!rows || rows.length === 0) {
    for (const d of DAY_KEYS) week[d] = walker ? { start: WALKER_START, end: WALKER_END } : { start: DEFAULT_START, end: DEFAULT_END };
    return week;
  }
  for (const r of rows) if ((DAY_KEYS as readonly string[]).includes(r.day)) week[r.day as DayKey] = { start: r.startTime, end: r.endTime };
  return week;
}

/** Day of the week and minutes since midnight, in India time, for an instant. */
function istParts(at: Date): { day: DayKey; minutes: number } {
  const { date, start } = dateToIst(at);
  return { day: DAY_KEYS[new Date(`${date}T00:00:00Z`).getUTCDay()]!, minutes: toMin(start) };
}

/** Is this instant inside the partner's hours for that day? (Start included, end excluded unless it is 8 pm.) */
export function isOnDuty(rows: HoursRow[] | null | undefined, at: Date, walker = false): boolean {
  const { day, minutes } = istParts(at);
  const slot = weekOf(rows, walker)[day];
  if (!slot) return false;
  const end = toMin(slot.end);
  return minutes >= toMin(slot.start) && (minutes < end || (end === LATEST_END && minutes === end));
}

const label = (hm: string): string => {
  const t = toMin(hm);
  const h = Math.floor(t / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(t % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const SHORT: Record<DayKey, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const ORDER: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** One line for the admin panel, e.g. "Mon–Sat 9:00 am – 7:00 pm · Sun off". */
export function hoursSummary(rows: HoursRow[] | null | undefined, walker = false): string {
  const week = weekOf(rows, walker);
  // Runs of neighbouring days that share the same hours.
  const runs: { from: DayKey; to: DayKey; text: string }[] = [];
  const off: string[] = [];
  for (const d of ORDER) {
    const slot = week[d];
    if (!slot) { off.push(SHORT[d]); continue; }
    const text = `${label(slot.start)} – ${label(slot.end)}`;
    const last = runs[runs.length - 1];
    if (last && last.text === text && ORDER.indexOf(last.to) === ORDER.indexOf(d) - 1) last.to = d;
    else runs.push({ from: d, to: d, text });
  }
  if (runs.length === 0) return 'Not working on any day';
  const parts = runs.map((r) => `${r.from === r.to ? SHORT[r.from] : `${SHORT[r.from]}–${SHORT[r.to]}`} ${r.text}`);
  if (runs.length === 1 && off.length === 0) return `Every day ${runs[0]!.text}`;
  return [...parts, ...(off.length ? [`${off.join(', ')} off`] : [])].join(' · ');
}

/** Hours block for the plugin's Partners page. */
export function hoursView(rows: HoursRow[] | null | undefined, now = new Date(), walker = false) {
  return { saved: !!rows && rows.length > 0, summary: hoursSummary(rows, walker), week: weekOf(rows, walker), onDutyNow: isOnDuty(rows, now, walker) };
}

/**
 * Splits partners into those on duty at a job's time and those who are not. A job with no fixed time (a walk someone wants
 * right now) is not limited by hours at all: the partner is online on purpose, and holding the request back could strand it.
 */
export async function splitByDuty(
  prisma: Pick<PrismaClient, 'partnerAvailability'>,
  partnerIds: string[],
  jobAt: Date | null | undefined,
  /** A dog walk: walkers who never saved hours count as working 6 am – 8 pm. */
  walk = false
): Promise<{ onDuty: Set<string>; skipped: string[] }> {
  const ids = [...new Set(partnerIds)];
  if (!jobAt || ids.length === 0) return { onDuty: new Set(ids), skipped: [] };
  const rows = await prisma.partnerAvailability.findMany({ where: { partnerId: { in: ids } }, select: { partnerId: true, day: true, startTime: true, endTime: true } });
  const byPartner = new Map<string, HoursRow[]>();
  for (const r of rows) byPartner.set(r.partnerId, [...(byPartner.get(r.partnerId) ?? []), r]);
  const onDuty = new Set<string>();
  const skipped: string[] = [];
  for (const id of ids) {
    if (isOnDuty(byPartner.get(id), jobAt, walk)) onDuty.add(id);
    else skipped.push(id);
  }
  return { onDuty, skipped };
}
