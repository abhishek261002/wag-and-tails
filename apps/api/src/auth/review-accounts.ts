import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * App store reviewers cannot receive our WhatsApp codes, so one customer number and one partner number can have a fixed
 * 6-digit code each: REVIEW_LOGIN_PHONE / REVIEW_LOGIN_CODE and REVIEW_PARTNER_PHONE / REVIEW_PARTNER_CODE. Each opens
 * only its own app. Leave the number or the code empty to switch it off.
 *
 * People outside the company hold these codes, so the review partner must never reach a real customer: they are offered,
 * and can take, only jobs booked by the review customer.
 */
const customerPhone = () => process.env['REVIEW_LOGIN_PHONE'] || null;
const partnerPhone = () => process.env['REVIEW_PARTNER_PHONE'] || null;

export function reviewApp(phone: string): 'customer' | 'partner' | null {
  if (phone && phone === customerPhone()) return 'customer';
  if (phone && phone === partnerPhone()) return 'partner';
  return null;
}

/** The fixed code for a reviewers' number, or null for everyone else. */
export function reviewCode(phone: string): string | null {
  const app = reviewApp(phone);
  const code = (app && process.env[app === 'customer' ? 'REVIEW_LOGIN_CODE' : 'REVIEW_PARTNER_CODE']) || '';
  return /^\d{6}$/.test(code) ? code : null;
}

export async function isReviewPartner(prisma: Pick<PrismaClient, 'user'>, userId: string): Promise<boolean> {
  const phone = partnerPhone();
  if (!phone) return false;
  return (await prisma.user.findUnique({ where: { id: userId }, select: { phone: true } }))?.phone === phone;
}

/** Added to the search for jobs a partner may see or take. Nothing for real partners. */
export async function reviewJobsOnly(prisma: Pick<PrismaClient, 'user'>, partnerId: string): Promise<Prisma.BookingWhereInput> {
  return (await isReviewPartner(prisma, partnerId)) ? { customer: { phone: customerPhone() ?? 'none' } } : {};
}

/** Added to searches for partners to alert, offer or assign: leaves the review partner out. */
export function realPartnersOnly(): Prisma.PartnerProfileWhereInput {
  const phone = partnerPhone();
  return phone ? { user: { phone: { not: phone } } } : {};
}
