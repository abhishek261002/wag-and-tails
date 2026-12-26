/**
 * "What happens if I cancel this booking now?" for the customer, with the words the app shows.
 *
 * Built on the rules in cancellation-policy.ts. Pure: it reads a booking's facts and returns the decision and the
 * wording, so the cancel drawer and the cancel itself always agree.
 */
import { appRules, type AppRules } from '../wp/wp-link.js';
import {
  customerCancel, partnerLate, reschedule, refundTimingText, round2, stageOf, CUSTOMER_CANCEL_REASONS,
  type Decision, type PayMode, type Service,
} from './cancellation-policy.js';

/** The reason a customer picks when the partner is late. Only offered in that case. */
export const PARTNER_LATE_REASON = 'Groomer or walker is running late';

export const CLOSED_STATUSES = ['draft', 'completed', 'cancelled', 'refunded', 'expired'];

export interface CancelFacts {
  type: 'grooming' | 'walking';
  status: string;
  paymentMethod: string | null;
  paymentStatus: string;
  total: number;
  couponCode: string | null;
  scheduledAt: Date | null;
  /** The desk gave it to one of the website's own groomers (told on WhatsApp): the same as a partner having accepted. */
  deskGroomer?: boolean;
  /** First status the booking had: a walk that started as 'searching_partner' is a Walk Now. */
  firstStatus: string | null;
  /** When a partner first accepted (the first 'assigned' or 'accepted' row). */
  acceptedAt: Date | null;
}

export interface CancelQuote {
  /** free / fee: the customer can cancel in the app. contact_team / not_allowed: they cannot. */
  outcome: Decision['outcome'];
  canCancel: boolean;
  fee: number;
  refund: number;
  paid: number;
  feeOnNextBooking: boolean;
  couponBack: boolean;
  couponCode: string | null;
  pointsBack: boolean;
  /** The partner is more than the allowed minutes late: the customer may cancel free. */
  partnerLate: boolean;
  headline: string;
  body: string;
  /** Shown when a refund is due. */
  refundNote: string | null;
  reasons: string[];
  /** Words for each line of the bill in the drawer. */
  lines: { label: string; value: string; kind?: 'bold' | 'fee' | 'back' }[];
  notes: { ok: boolean; text: string }[];
  /** Can the customer move this booking themselves right now? */
  reschedule: { outcome: 'free' | 'team_decides' | 'not_allowed'; hours: number };
  /** Text for the reschedule drawer when the team must help. */
  rescheduleBody: string;
}

const rs = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2)}`;
const hoursText = (h: number) => `${h} hour${h === 1 ? '' : 's'}`;

/** The decision for a customer cancelling right now: the fee, the refund and what comes back. One place for the quote and the cancel. */
export function decideCancel(f: CancelFacts, now: Date = new Date(), r: AppRules = appRules()) {
  const service: Service = f.type;
  const mode: PayMode = f.type === 'walking' || f.paymentMethod === 'cash_after_service' ? 'after' : 'online';
  const paid = f.paymentStatus === 'paid' ? round2(f.total) : 0;
  const plain = stageOf(f.status);
  // Those groomers do not report travelling or arriving, so the desk's booking simply counts as accepted.
  const stage = plain === 'no_partner' && f.deskGroomer ? 'accepted' : plain;
  const walkKind = f.type === 'walking' ? (f.firstStatus === 'searching_partner' ? 'now' : 'later') : undefined;

  let d = customerCancel({ service, mode, paid, stage, scheduledAt: f.scheduledAt, now, walkKind, acceptedAt: f.acceptedAt }, r);

  // The partner is late: free with everything back. Not for Walk Now, whose time is "now".
  // Nothing says whether the desk's own groomer has arrived, so after the start time the team decides, never the app.
  if (stage !== plain && f.scheduledAt && f.scheduledAt <= now) {
    d = { ...d, outcome: 'contact_team', fee: 0, refund: 0, feeOnNextBooking: false, partnerPay: 0, partnerPayWhenCollected: false, countsAsLate: false, reason: 'The appointment time has come. Please contact our team.' };
  }
  const late = stage === plain && walkKind !== 'now' && (stage === 'accepted' || stage === 'travelling')
    ? partnerLate({ scheduledAt: f.scheduledAt, now, paid, arrived: false }, r)
    : null;
  const isLate = !!late?.available;
  if (isLate && late) d = late;
  return { d, isLate, mode, paid, stage, walkKind };
}

export function buildCancelQuote(f: CancelFacts, now: Date = new Date(), r: AppRules = appRules()): CancelQuote {
  const { d, isLate, mode, paid, stage, walkKind } = decideCancel(f, now, r);
  const word = f.type === 'walking' ? 'walker' : 'groomer';

  const canCancel = d.outcome === 'free' || d.outcome === 'fee';
  const labelPaid = mode === 'online' && paid > 0;
  let headline = '';
  let body = '';
  const lines: CancelQuote['lines'] = [];
  const notes: CancelQuote['notes'] = [];

  if (d.outcome === 'contact_team' || d.outcome === 'not_allowed') {
    headline = stage === 'in_progress' ? `Your ${word} is working now` : stage === 'arrived' ? `Your ${word} has arrived` : stage === 'accepted' ? 'Your appointment time has come' : `Your ${word} is on the way`;
    body = d.outcome === 'not_allowed'
      ? 'The service has already started, so the app cannot cancel it. Please call or message our team.'
      : `The app can no longer cancel this ${f.type === 'walking' ? 'walk' : 'booking'}. Please call or message our team and we will help you straight away.`;
  } else if (d.outcome === 'free') {
    if (isLate) {
      headline = 'Free cancellation, full refund';
      body = `Your ${word} is more than ${r.partnerLateMins} minutes late, so there is no charge.`;
    } else if (stage === 'no_partner') {
      headline = 'Free cancellation';
      body = `No ${word} has accepted this ${f.type === 'walking' ? 'walk' : 'booking'} yet, so there is no charge.`;
    } else if (f.type === 'walking') {
      headline = 'Free cancellation';
      body = walkKind === 'now'
        ? `Your walker accepted less than ${r.walkNowFreeMins} minutes ago, so there is no charge. After that a ${rs(r.walkNowFee)} charge applies.`
        : 'Your walker has not started travelling yet, so there is no charge.';
    } else {
      headline = 'Free cancellation';
      body = `You are cancelling more than ${hoursText(r.freeCancelHours)} before the appointment, so there is no charge.`;
    }
    if (labelPaid) {
      lines.push({ label: 'Paid online', value: rs(paid) }, { label: 'Cancellation charge', value: rs(0) }, { label: 'You get back', value: rs(d.refund), kind: 'back' });
    }
  } else {
    // fee
    if (d.feeOnNextBooking) {
      headline = `${rs(d.fee)} will be added to your next ${f.type === 'walking' ? 'walk' : 'booking'}`;
      body = f.type === 'walking'
        ? `Your walker accepted more than ${r.walkNowFreeMins} minutes ago. You pay nothing now.`
        : `You are cancelling less than ${hoursText(r.freeCancelHours)} before the appointment. You pay nothing now.`;
      lines.push({ label: 'Cancellation charge', value: rs(d.fee), kind: 'fee' }, { label: 'Pay now', value: rs(0) });
    } else {
      headline = `A ${rs(d.fee)} cancellation charge applies`;
      body = `You are cancelling less than ${hoursText(r.freeCancelHours)} before the appointment. We keep ${rs(d.fee)} and refund the rest.`;
      lines.push({ label: 'Paid online', value: rs(paid) }, { label: 'Cancellation charge', value: `-${rs(d.fee)}`, kind: 'fee' }, { label: 'You get back', value: rs(d.refund), kind: 'back' });
    }
  }

  if (canCancel && f.couponCode) {
    notes.push(d.couponBack ? { ok: true, text: `Coupon ${f.couponCode} comes back to you` } : { ok: false, text: `Coupon ${f.couponCode} is not returned` });
  }
  // Reward points are not stored on the booking itself, so they are explained in the policy text, not here.

  const refundNote = canCancel && d.refund > 0 ? `Our team approves each refund first. ${refundTimingText(r)}` : null;
  const re = reschedule({ scheduledAt: f.scheduledAt, now, stage }, r);

  return {
    outcome: d.outcome, canCancel, fee: d.fee, refund: d.refund, paid, feeOnNextBooking: d.feeOnNextBooking,
    couponBack: d.couponBack, couponCode: f.couponCode, pointsBack: d.pointsBack, partnerLate: isLate,
    headline, body, refundNote,
    reasons: isLate ? [PARTNER_LATE_REASON, ...CUSTOMER_CANCEL_REASONS] : [...CUSTOMER_CANCEL_REASONS],
    lines, notes,
    reschedule: { outcome: re.outcome, hours: r.rescheduleHours },
    rescheduleBody: re.outcome === 'team_decides'
      ? `Your ${f.type === 'walking' ? 'walk' : 'booking'} is less than ${hoursText(r.rescheduleHours)} away, so the app can no longer move it. Please call or message our team and we will find you a new time.`
      : re.reason,
  };
}

/** One line for the booking record and the desk: what the customer cancelled and what it cost. */
export function cancelRecordText(q: CancelQuote, reason: string): string {
  const money = q.feeOnNextBooking
    ? `Charge ${rs(q.fee)} to be added to the next booking.`
    : q.fee > 0
      ? `Charge ${rs(q.fee)} kept${q.refund > 0 ? `, refund ${rs(q.refund)} to approve` : ''}.`
      : q.refund > 0 ? `Free, refund ${rs(q.refund)} to approve.` : 'Free.';
  return `Cancelled by customer: ${reason}. ${money}${q.partnerLate ? ' Partner was late.' : ''}`;
}

/** The cancellation policy in plain lines, built from the client's numbers. Shown from the customer's checkout and booking screens. */
export function cancellationPolicyText(r: AppRules = appRules()): { sections: { title: string; lines: string[] }[] } {
  return {
    sections: [
      {
        title: 'Grooming',
        lines: [
          `Free to cancel up to ${hoursText(r.freeCancelHours)} before the appointment.`,
          `Later than that, ${rs(r.lateCancelFee)} is kept from an online payment, or added to your next booking if you pay after the service.`,
          'Free to cancel at any time while no groomer has been confirmed.',
          `Free to reschedule up to ${hoursText(r.rescheduleHours)} before, as often as you like. After that, our team will help you.`,
          'Once your groomer is on the way, please call or message our team.',
        ],
      },
      {
        title: 'Dog walks',
        lines: [
          `Walk Now: free before a walker accepts, and for ${r.walkNowFreeMins} minutes after. Then ${rs(r.walkNowFee)}.`,
          'Walk for later: free until your walker starts travelling.',
          `Walker has arrived: ${rs(r.walkArrivedFee)}.`,
        ],
      },
      {
        title: 'If we cancel, or your partner is late',
        lines: [
          `If we cancel, or your partner is more than ${r.partnerLateMins} minutes late, you get a full refund and your coupon and points back.`,
          'If the groomer you chose cannot make it, we are sorry. You can choose to find someone else, pick a new time, or cancel with a full refund.',
          'If you booked with "find instantly" and your groomer cannot make it, we send the booking straight to the other groomers near you and tell you. Your time slot does not change.',
        ],
      },
      {
        title: 'If nobody accepts',
        lines: [
          `Walk Now: if no walker accepts within ${r.walkNowSearchMins} minutes, the request closes and you are not charged.`,
          `Walk for later: we tell you ${r.walkLaterWarnHours} hours before if no walker has accepted, and close it ${r.walkLaterCloseMins} minutes before.`,
          `Grooming: we tell you ${hoursText(r.groomingWarnHours)} before if we are still finding a groomer. At the appointment time our team calls you to agree a new time, or you cancel with a full refund.`,
        ],
      },
      {
        title: 'At your door',
        lines: [
          `If nobody is home, your partner waits ${r.noShowMins} minutes and tries to reach you. For grooming paid online, ${r.noShowRefundPct}% is refunded. If you pay after the service, a ${rs(r.noShowVisitFee)} visit fee is added to your next booking.`,
          'If your pet is not safe to handle or becomes unwell, the service stops and you are not charged. If you ask us to stop partway, you pay for the work completed.',
        ],
      },
      {
        title: 'Store orders',
        lines: [
          'You can cancel a whole order from its page until it is dispatched. If you paid online, your refund is approved by our team first.',
          `Cash on delivery is switched off after ${r.codRefusalLimit} orders refused at the door.`,
        ],
      },
      {
        title: 'Refunds',
        lines: [`Our team approves each refund. It goes to your original payment method. ${refundTimingText(r)} Nothing is deducted.`],
      },
    ],
  };
}
