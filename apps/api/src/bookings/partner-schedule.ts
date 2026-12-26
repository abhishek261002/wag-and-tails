// One partner, one place at a time: a partner's jobs may not overlap, and between the end of one and the start of the
// next there must be time to travel. The travel time is set per city in the website's admin panel (Cities & walking).
import { ConflictException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { dateToIst } from '../wp/wp-link.js';

/** Statuses in which a partner holds a job. */
export const HELD = ['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'] as const;
/** Used until the website has sent its city list. */
export const DEFAULT_GAP_MINUTES = 30;
const DEFAULT_JOB_MINUTES = 60;
const MIN = 60_000;
/** No job is longer than this, so nothing that started earlier can still matter. */
const LONGEST_JOB_MS = 12 * 60 * MIN;

type Db = Pick<PrismaClient, 'booking' | 'wpCity'> | Prisma.TransactionClient;

export interface Span { start: number; end: number }
export interface HeldJob extends Span { id: string; ref: string | null }
export interface JobTimes {
  id?: string;
  type: string;
  status?: string;
  scheduledAt: Date | null;
  durationMinutes?: number | null;
  package?: { durationMinutes: number | null } | null;
}

/** When a job starts and ends. A walk wanted now starts now, however long ago it was asked for. */
export function spanOf(b: JobTimes, now = new Date()): Span {
  const minutes = b.durationMinutes || b.package?.durationMinutes || (b.type === 'walking' ? 30 : DEFAULT_JOB_MINUTES);
  let start = b.scheduledAt?.getTime() ?? now.getTime();
  if (b.type === 'walking' && (b.status === 'searching_partner' || !b.scheduledAt)) start = Math.max(start, now.getTime());
  let end = start + minutes * MIN;
  // Running over: the partner is still there.
  if (b.status === 'in_progress') end = Math.max(end, now.getTime());
  return { start, end };
}

/** Too close: they overlap, or there is less than the travel time between them. Exactly the travel time apart is fine. */
export const tooClose = (a: Span, b: Span, gapMinutes: number) =>
  a.start < b.end + gapMinutes * MIN && b.start < a.end + gapMinutes * MIN;

/** The first start from `from` that suits a job of this length around the jobs already held. */
export function nextFree(held: Span[], want: Span, gapMinutes: number): number {
  const length = want.end - want.start;
  let at = want.start;
  for (const h of [...held].sort((x, y) => x.start - y.start)) {
    if (tooClose(h, { start: at, end: at + length }, gapMinutes)) at = h.end + gapMinutes * MIN;
  }
  return at;
}

export async function gapMinutesFor(db: Db, b: { wpCityId?: string | null; address?: { city: string } | null }): Promise<number> {
  const select = { gapMinutes: true };
  const row = (b.wpCityId ? await db.wpCity.findUnique({ where: { id: b.wpCityId }, select }) : null)
    ?? (b.address?.city ? await db.wpCity.findFirst({ where: { name: { equals: b.address.city.trim(), mode: 'insensitive' } }, select }) : null);
  return row?.gapMinutes ?? DEFAULT_GAP_MINUTES;
}

/**
 * Jobs each partner holds around a time. `withRequests` also counts bookings still waiting for that partner's answer
 * (another customer chose them), so two customers are not both offered the same partner for the same time.
 */
export async function heldJobs(
  db: Db, partnerIds: string[], around: Span, opts: { excludeId?: string; withRequests?: boolean } = {}
): Promise<Map<string, HeldJob[]>> {
  const out = new Map<string, HeldJob[]>();
  if (!partnerIds.length) return out;
  const now = new Date();
  const rows = await db.booking.findMany({
    where: {
      ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}),
      scheduledAt: { gte: new Date(around.start - LONGEST_JOB_MS), lte: new Date(around.end + LONGEST_JOB_MS) },
      OR: [
        { partnerId: { in: partnerIds }, status: { in: [...HELD] } },
        ...(opts.withRequests ? [{
          partnerId: null, assignmentMode: 'specific' as const, requestedPartnerId: { in: partnerIds }, requestOutcome: null, deskGroomer: null,
          OR: [
            { status: { in: ['needs_partner' as const, 'searching_partner' as const, 'confirmed' as const] }, requestExpiresAt: { gt: now } },
            { status: 'pending_payment' as const, createdAt: { gt: new Date(now.getTime() - 20 * MIN) } },
          ],
        }] : []),
      ],
    },
    select: {
      id: true, wpRef: true, type: true, status: true, scheduledAt: true, durationMinutes: true, partnerId: true, requestedPartnerId: true,
      package: { select: { durationMinutes: true } },
    },
  });
  for (const r of rows) {
    const who = r.partnerId ?? r.requestedPartnerId!;
    out.set(who, [...(out.get(who) ?? []), { id: r.id, ref: r.wpRef, ...spanOf(r, now) }]);
  }
  return out;
}

/** "2:15 pm" in India time. */
export function clock(ms: number): string {
  const [h, m] = dateToIst(new Date(ms)).start.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Which of these partners cannot do a job at this time. */
export async function busyPartners(
  db: Db, partnerIds: string[], span: Span, gapMinutes: number, opts: { excludeId?: string; withRequests?: boolean } = {}
): Promise<Set<string>> {
  const held = await heldJobs(db, partnerIds, span, opts);
  return new Set([...held].filter(([, jobs]) => jobs.some((j) => tooClose(j, span, gapMinutes))).map(([id]) => id));
}

/**
 * Runs `take` only if the partner is free for the booking, holding a lock on that partner meanwhile, so two jobs taken at
 * the same moment cannot both get through. `say` words the refusal for whoever is asking.
 */
export async function whilePartnerFree<T>(
  prisma: PrismaClient, partnerId: string, bookingId: string,
  say: (f: { jobAt: string; freeFrom: string; gapMinutes: number; ref: string | null }) => string,
  take: (tx: Prisma.TransactionClient) => Promise<T>,
  opts: { scheduledAt?: Date } = {}
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'partner-jobs:' + partnerId}))`;
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { address: { select: { city: true } }, package: { select: { durationMinutes: true } } },
    });
    const span = spanOf(opts.scheduledAt ? { ...b, scheduledAt: opts.scheduledAt } : b);
    const gapMinutes = await gapMinutesFor(tx, b);
    const jobs = (await heldJobs(tx, [partnerId], span, { excludeId: bookingId })).get(partnerId) ?? [];
    const clash = jobs.find((j) => tooClose(j, span, gapMinutes));
    if (clash) {
      const freeFrom = clock(nextFree(jobs, span, gapMinutes));
      throw new ConflictException({ code: 'PARTNER_BUSY', message: say({ jobAt: clock(clash.start), freeFrom, gapMinutes, ref: clash.ref }) });
    }
    return take(tx);
  }, { timeout: 15_000, maxWait: 10_000 });
}
