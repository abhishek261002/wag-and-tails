import type { PrismaService } from '../prisma/prisma.service.js';

export interface EffectiveSettings {
  defaultCommissionPct: number;
  commissionLimit: number;
  maxPartnerDiscountPct: number;
  /** How much of a partner discount the partner pays when a discount does not say (100 = all of it). */
  partnerDiscountPartnerPct: number;
}

export async function loadSettings(prisma: PrismaService): Promise<EffectiveSettings> {
  const s = await prisma.platformSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  return {
    defaultCommissionPct: Number(s.defaultCommissionPct),
    commissionLimit: Number(s.commissionLimit),
    maxPartnerDiscountPct: Number(s.maxPartnerDiscountPct),
    partnerDiscountPartnerPct: Number(s.partnerDiscountPartnerPct),
  };
}

/** Outstanding commission per partner (sum of ledger amounts; negative means the partner is in credit). */
export async function loadDues(prisma: PrismaService, partnerIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>(partnerIds.map((id) => [id, 0]));
  if (!partnerIds.length) return map;
  const rows = await prisma.partnerLedgerEntry.groupBy({
    by: ['partnerId'],
    where: { partnerId: { in: partnerIds } },
    _sum: { amount: true },
  });
  for (const r of rows) map.set(r.partnerId, Math.round(Number(r._sum.amount ?? 0) * 100) / 100);
  return map;
}

export interface ActiveOffer { pct: number; partnerSharePct: number }

/** The discount each partner is offering right now (active, inside its window), with how much of it the partner pays. */
export async function loadActiveOffers(prisma: PrismaService, partnerIds: string[], now = new Date()): Promise<Map<string, ActiveOffer>> {
  const map = new Map<string, ActiveOffer>();
  if (!partnerIds.length) return map;
  const rows = await prisma.partnerDiscount.findMany({
    where: { partnerId: { in: partnerIds }, status: 'active', startsAt: { lte: now }, endsAt: { gte: now } },
    orderBy: { createdAt: 'asc' },
  });
  for (const r of rows) map.set(r.partnerId, { pct: Number(r.percent), partnerSharePct: Number(r.partnerSharePct) }); // newest wins
  return map;
}

/** Discount percent currently valid for each partner (active status, inside its window). */
export async function loadActiveDiscounts(prisma: PrismaService, partnerIds: string[], now = new Date()): Promise<Map<string, number>> {
  const offers = await loadActiveOffers(prisma, partnerIds, now);
  return new Map([...offers].map(([id, o]) => [id, o.pct]));
}

export const limitFor = (override: unknown, settings: EffectiveSettings) =>
  override == null ? settings.commissionLimit : Number(override);

export const isOverLimit = (due: number, limit: number) => limit > 0 && due >= limit;

/**
 * The discount a customer really gets for picking this partner: active, inside its window, not above the allowed
 * maximum, and not for a salaried team partner (their jobs have no split).
 */
export async function partnerOfferFor(prisma: PrismaService, partnerId: string | null | undefined): Promise<ActiveOffer | null> {
  if (!partnerId) return null;
  const [p, settings, offers] = await Promise.all([
    prisma.partnerProfile.findUnique({ where: { userId: partnerId }, select: { employmentType: true } }),
    loadSettings(prisma),
    loadActiveOffers(prisma, [partnerId]),
  ]);
  const offer = offers.get(partnerId);
  if (!p || p.employmentType === 'team' || !offer || offer.pct > settings.maxPartnerDiscountPct) return null;
  return offer;
}

/** The commission % each of these partners works on: their own, or the default. For the pay shown in new-job alerts. */
export async function loadCommissionPcts(prisma: PrismaService, partnerIds: string[]): Promise<{ of: (id: string) => number; standard: number }> {
  const [settings, rows] = await Promise.all([
    loadSettings(prisma),
    prisma.partnerProfile.findMany({ where: { userId: { in: partnerIds }, commissionPct: { not: null } }, select: { userId: true, commissionPct: true } }),
  ]);
  const own = new Map(rows.map((r) => [r.userId, Number(r.commissionPct)]));
  return { of: (id) => own.get(id) ?? settings.defaultCommissionPct, standard: settings.defaultCommissionPct };
}
