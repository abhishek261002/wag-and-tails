import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { WpJobsService, publicTrackUrl } from './wp-jobs.service.js';
import { istToDate, jobStatusFor, toAppPhone } from './wp-link.js';

const ABS = () => (process.env['PUBLIC_API_URL'] ?? process.env['API_URL'] ?? '').replace(/\/+$/, '').replace(/\/api\/v1$/, '');
const abs = (u: string | null | undefined) => (!u ? null : /^https?:\/\//.test(u) ? u : `${ABS()}${u}`);

/** The steps a customer sees, in order; each is reached when the booking first gets one of these statuses. */
const STEPS: { key: string; label: string; statuses: string[] }[] = [
  { key: 'booked', label: 'Booked', statuses: ['confirmed', 'needs_partner', 'searching_partner', 'draft', 'pending_payment'] },
  { key: 'assigned', label: 'Groomer assigned', statuses: ['assigned', 'accepted'] },
  { key: 'on_the_way', label: 'On the way', statuses: ['partner_on_the_way'] },
  { key: 'arrived', label: 'Arrived', statuses: ['arrived'] },
  { key: 'in_progress', label: 'Grooming', statuses: ['in_progress'] },
  { key: 'completed', label: 'Done', statuses: ['completed'] },
];

/**
 * What a website customer can see and do about their own booking in My account. The website (plugin) is the system of
 * record for the booking; the groomer, the live job and the money rules live here. Everything below is "the same thing the
 * app does", keyed by the booking's website reference and the customer's phone, so the website and the apps can never
 * disagree about a cancellation fee or a refund.
 */
@Injectable()
export class WpAccountService {
  constructor(private prisma: PrismaService, private moduleRef: ModuleRef, private jobs: WpJobsService) {}

  private async bookings() {
    const { BookingsService } = await import('../bookings/bookings.service.js');
    return this.moduleRef.get(BookingsService, { strict: false });
  }

  /** This customer's booking, found by the website reference and the phone number the website knows them by. */
  private async mine(ref: string, phone: string) {
    const p = toAppPhone(phone);
    if (!p || !/^[A-Za-z0-9-]{4,40}$/.test(String(ref ?? ''))) throw new NotFoundException('Booking not found');
    const b = await this.prisma.booking.findFirst({
      where: { wpRef: ref, customer: { phone: p } },
      include: {
        address: true,
        partner: { include: { user: { include: { profile: true } } } },
        statusHistory: { orderBy: { changedAt: 'asc' }, select: { status: true, changedAt: true } },
      },
    });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }

  async detail(ref: string, phone: string) {
    const b = await this.mine(ref, phone);
    const svc = await this.bookings();
    // One of the website's own groomers (not in the app) has it: confirmed, but there is no live tracking or code.
    const own = !b.partnerId && ['confirmed', 'needs_partner'].includes(b.status) ? b.deskGroomer : null;
    const stage = own ? 'assigned' : jobStatusFor(b);
    const prof = b.partner?.user.profile;
    const shortName = prof ? `${prof.firstName}${prof.lastName ? ' ' + prof.lastName.charAt(0) + '.' : ''}`.trim() : null;

    const reachedAt = (statuses: string[]) => b.statusHistory.find((h) => statuses.includes(h.status))?.changedAt ?? null;
    const timeline = b.status === 'cancelled'
      ? [
          { key: 'booked', label: 'Booked', at: reachedAt(STEPS[0]!.statuses) ?? b.createdAt, done: true },
          { key: 'cancelled', label: 'Cancelled', at: b.cancelledAt, done: true },
        ]
      : STEPS.map((s) => ({ key: s.key, label: s.label, at: s.key === 'booked' ? reachedAt(s.statuses) ?? b.createdAt : reachedAt(s.statuses), done: false }));
    if (b.status !== 'cancelled') {
      const order = STEPS.map((s) => s.key);
      const current = b.status === 'completed' ? 'completed' : stage === 'on_the_way' || stage === 'arrived' || stage === 'in_progress' || stage === 'assigned' ? stage : 'booked';
      const idx = order.indexOf(current);
      timeline.forEach((t, i) => { t.done = i <= idx; });
    }

    const live = ['on_the_way', 'arrived', 'in_progress'].includes(stage);
    const [money, review, eta] = await Promise.all([
      svc.moneyStatus(b.id, b.customerId).catch(() => null),
      svc.getReview(b.id, b.customerId).catch(() => null),
      stage === 'on_the_way' ? this.jobs.etaMins(b as any).catch(() => null) : Promise.resolve(null),
    ]);

    return {
      ref: b.wpRef,
      status: b.status,
      stage,
      scheduledAt: b.scheduledAt,
      partner: b.partner
        ? { name: shortName, photo: abs(b.partner.photoUrl ?? prof?.avatarUrl), rating: Number(b.partner.rating), reviews: b.partner.reviewCount, jobs: b.partner.completedJobs }
        : b.deskGroomer ? { name: b.deskGroomer, photo: null, rating: 0, reviews: 0, jobs: 0 } : null,
      // Codes are shown only while they are needed, to the customer who owns the booking.
      startCode: b.partnerId && ['partner_on_the_way', 'arrived'].includes(b.status) ? b.startOtp : null,
      endCode: b.status === 'in_progress' ? b.endOtp : null,
      etaMins: eta,
      trackUrl: live ? publicTrackUrl(b.trackToken) : null,
      timeline: timeline.map((t) => ({ ...t, at: t.at ? new Date(t.at).toISOString() : null })),
      money,
      review,
      canReview: b.status === 'completed' && !!b.partnerId && !review,
    };
  }

  /** What cancelling or moving costs right now, in the words the app shows. */
  async quote(ref: string, phone: string) {
    const b = await this.mine(ref, phone);
    return (await this.bookings()).cancelQuote(b.id, b.customerId);
  }

  async cancel(ref: string, phone: string, reason: string) {
    const b = await this.mine(ref, phone);
    await (await this.bookings()).cancel(b.id, b.customerId, 'customer', reason, 'website');
    return { ok: true, ...(await this.detail(ref, phone)) };
  }

  async reschedule(ref: string, phone: string, date: string, start: string, reason?: string) {
    const b = await this.mine(ref, phone);
    const at = istToDate(date, start);
    if (!at) throw new BadRequestException('Choose a date and time');
    await (await this.bookings()).reschedule(b.id, b.customerId, at.toISOString(), reason, 'website');
    return { ok: true, ...(await this.detail(ref, phone)) };
  }

  async review(ref: string, phone: string, rating: number, comment?: string) {
    const b = await this.mine(ref, phone);
    await (await this.bookings()).addReview(b.id, b.customerId, { rating, comment });
    return { ok: true, ...(await this.detail(ref, phone)) };
  }
}
