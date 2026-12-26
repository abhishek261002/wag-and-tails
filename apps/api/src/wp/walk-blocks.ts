// Times the admin locked for dog walks on the website (Lock time slots). They arrive with the website's settings.
import type { PrismaClient } from '@prisma/client';
import { dateToIst } from './wp-link.js';

export interface WalkBlock { city: string; from: string; to: string; start: string; end: string }

const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };

export function hitsWalkBlock(blocks: unknown, cityId: string, at: Date, minutes: number): boolean {
  if (!Array.isArray(blocks)) return false;
  const { date, start } = dateToIst(at);
  const s = toMin(start);
  return (blocks as WalkBlock[]).some((b) =>
    b && (b.city === 'all' || b.city === cityId) && date >= b.from && date <= b.to &&
    s < (b.end ? toMin(b.end) : 1440) && (b.start ? toMin(b.start) : 0) < s + minutes);
}

export async function walkTimeLocked(prisma: Pick<PrismaClient, 'wpSyncState'>, cityId: string, at: Date, minutes: number): Promise<boolean> {
  const row = await prisma.wpSyncState.findUnique({ where: { key: 'config' }, select: { value: true } });
  return hitsWalkBlock((row?.value as any)?.walkBlocks, cityId, at, minutes);
}
