/**
 * The cancellation and refund policy, in one place.
 *
 * Every question "what does this cancellation cost, what is refunded, does the coupon or the partner get anything?"
 * is answered here and nowhere else, so the app, the website and the desk cannot disagree. These are pure functions:
 * they read the numbers from `AppRules` (set in the plugin under Apps and partners → Cancellations and refunds) and
 * return a decision. Nothing here touches the database or sends anything.
 *
 * Source: the client's answers of 2 December 2026, see docs/cancellation-policy-plan.md. Answers the client left open
 * use the suggested ones from that document (C1 to C12), noted where they apply.
 *
 * Money is in rupees, rounded to 2 places.
 */
import { appRules, type AppRules } from '../wp/wp-link.js';

export type Service = 'grooming' | 'walking';
/** Online = paid before the visit. After = pays the partner after the service (always the case for walks). */
export type PayMode = 'online' | 'after';

/** Where the booking is in its life, from the customer's point of view. */
export type Stage =
  | 'no_partner'   // draft, unpaid, confirmed, needs_partner, searching_partner: nobody has accepted
  | 'accepted'     // a partner accepted (assigned / accepted)
  | 'travelling'   // partner_on_the_way
  | 'arrived'      // arrived
  | 'in_progress';

/** Maps the booking status in the database to a Stage. */
export function stageOf(status: string): Stage {
  switch (status) {
    case 'assigned':
    case 'accepted':
      return 'accepted';
    case 'partner_on_the_way':
      return 'travelling';
    case 'arrived':
      return 'arrived';
    case 'in_progress':
      return 'in_progress';
    default:
      return 'no_partner';
  }
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 3_600_000;
const minsBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 60_000;

/** What a decision looks like, whoever cancels. */
export interface Decision {
  /**
   * free         nothing is charged
   * fee          the customer is charged `fee`
   * contact_team the app cannot do it; the customer must call or message the team (the team applies the rules by hand)
   * team_decides the team decides each case (reschedule after the deadline)
   * not_allowed  this action is not possible in this state
   */
  outcome: 'free' | 'fee' | 'contact_team' | 'team_decides' | 'not_allowed';
  /** The charge: kept from an online payment, or added to the next booking. */
  fee: number;
  /** Money back to the customer now (before the team approves it). Only for online payments. */
  refund: number;
  /** For customers who pay after service: the fee goes onto their next booking. */
  feeOnNextBooking: boolean;
  /** The coupon used goes back to the customer. */
  couponBack: boolean;
  /** If the coupon has expired and this is our fault, a replacement is issued. */
  couponReplacementIfExpired: boolean;
  /** The reward points used go back. */
  pointsBack: boolean;
  /** What the partner earns for this job. 0 = nothing. */
  partnerPay: number;
  /** The partner is paid only once the fee has been collected from the customer. */
  partnerPayWhenCollected: boolean;
  /** Counts towards "repeated late cancellations". */
  countsAsLate: boolean;
  /** Short reason in plain words, for the app and the desk. */
  reason: string;
}

const base: Decision = {
  outcome: 'free', fee: 0, refund: 0, feeOnNextBooking: false, couponBack: false, couponReplacementIfExpired: false,
  pointsBack: false, partnerPay: 0, partnerPayWhenCollected: false, countsAsLate: false, reason: '',
};
const mk = (d: Partial<Decision>): Decision => ({ ...base, ...d });

/** A cancellation that costs nothing and gives everything back. */
const freeAndFull = (paid: number, reason: string, ours = false): Decision =>
  mk({ outcome: 'free', refund: round2(paid), couponBack: true, couponReplacementIfExpired: ours, pointsBack: true, reason });

/** Keeps `fee` (never more than was paid for online payments) and pays the partner. */
function charge(opts: { mode: PayMode; paid: number; fee: number; partnerPay: number; reason: string; countsAsLate?: boolean }): Decision {
  const { mode, paid, reason } = opts;
  if (mode === 'online') {
    const kept = round2(Math.min(opts.fee, paid));
    return mk({
      outcome: kept > 0 ? 'fee' : 'free', fee: kept, refund: round2(paid - kept),
      partnerPay: Math.min(opts.partnerPay, kept), countsAsLate: opts.countsAsLate ?? false, reason,
    });
  }
  const fee = round2(opts.fee);
  return mk({
    outcome: fee > 0 ? 'fee' : 'free', fee, feeOnNextBooking: fee > 0, refund: 0,
    partnerPay: Math.min(opts.partnerPay, fee), partnerPayWhenCollected: fee > 0, countsAsLate: opts.countsAsLate ?? false, reason,
  });
}

// ── 1 and 2. The customer cancels ────────────────────────────────────────────────────────────────────────────────

export interface CustomerCancelInput {
  service: Service;
  mode: PayMode;
  /** Amount paid online so far (0 when paying after service). */
  paid: number;
  stage: Stage;
  /** The appointment or walk time. For a rescheduled booking this is the NEW time (answer 3.4). */
  scheduledAt: Date | null;
  now: Date;
  /** Walks only: "now" = instant request, "later" = booked for a time. */
  walkKind?: 'now' | 'later';
  /** Walks only: when the walker accepted a Walk Now request. */
  acceptedAt?: Date | null;
}

export function customerCancel(i: CustomerCancelInput, r: AppRules = appRules()): Decision {
  const { stage } = i;
  if (stage === 'in_progress') return mk({ outcome: 'not_allowed', reason: 'The service has already started. Ask the partner or our team to stop it.' });

  // Nobody has accepted: free at any time, with everything back (1.6, 2.1).
  if (stage === 'no_partner') return freeAndFull(i.paid, 'No partner has accepted yet, so there is no charge.');

  if (i.service === 'walking') return walkCancel(i, r);

  // Grooming.
  if (stage === 'travelling') return mk({ outcome: 'contact_team', reason: 'Your groomer is on the way. Please contact our team to cancel.' }); // 1.4
  if (stage === 'arrived') return mk({ outcome: 'contact_team', reason: 'Your groomer has arrived. Please contact our team.' });

  const hoursLeft = i.scheduledAt ? hoursBetween(i.now, i.scheduledAt) : Infinity;
  if (hoursLeft >= r.freeCancelHours) return freeAndFull(i.paid, `Free cancellation until ${r.freeCancelHours} hours before.`); // 1.1
  // Late: ₹300 kept from an online payment (never more than was paid, C5), or added to the next booking (1.2, 1.3).
  return charge({
    mode: i.mode, paid: i.paid, fee: r.lateCancelFee, partnerPay: r.partnerCancelPay, countsAsLate: true,
    reason: `Cancelled less than ${r.freeCancelHours} hours before, so a ₹${r.lateCancelFee} charge applies.`,
  });
}

function walkCancel(i: CustomerCancelInput, r: AppRules): Decision {
  const kind = i.walkKind ?? 'later';
  // Walks are paid after the walk, so every fee goes onto the next booking. The partner gets the fee collected (C2).
  const fee = (amount: number, reason: string) => charge({ mode: 'after', paid: 0, fee: amount, partnerPay: amount, reason });

  if (i.stage === 'arrived') {
    // 2.4. Not possible in the app: the team applies the arrived fee.
    return mk({ outcome: 'contact_team', fee: r.walkArrivedFee, feeOnNextBooking: true, partnerPay: r.walkArrivedFee, partnerPayWhenCollected: true,
      reason: `Your walker has arrived. Please contact our team. A ₹${r.walkArrivedFee} charge applies.` });
  }
  if (kind === 'now') {
    // 2.2: free for N minutes after a walker accepts, then a fee. Travelling still follows this rule for Walk Now.
    const since = i.acceptedAt ? minsBetween(i.acceptedAt, i.now) : 0;
    if (since <= r.walkNowFreeMins) return freeAndFull(0, `Free for ${r.walkNowFreeMins} minutes after a walker accepts.`);
    return fee(r.walkNowFee, `More than ${r.walkNowFreeMins} minutes after the walker accepted, so a ₹${r.walkNowFee} charge applies.`);
  }
  // Walk for later (2.3): free until the walker starts travelling. After that, only through the team (C4).
  if (i.stage === 'travelling') return mk({ outcome: 'contact_team', reason: 'Your walker is on the way. Please contact our team to cancel.' });
  return freeAndFull(0, 'Free until your walker starts travelling.');
}

// ── 3. Rescheduling ──────────────────────────────────────────────────────────────────────────────────────────────

export interface RescheduleInput { scheduledAt: Date | null; now: Date; stage: Stage }

/** Free up to N hours before, any number of times (3.1, 3.2). Later: our team decides (3.3). */
export function reschedule(i: RescheduleInput, r: AppRules = appRules()): { outcome: 'free' | 'team_decides' | 'not_allowed'; reason: string } {
  if (i.stage === 'travelling' || i.stage === 'arrived' || i.stage === 'in_progress') return { outcome: 'not_allowed', reason: 'The partner has already started.' };
  const hoursLeft = i.scheduledAt ? hoursBetween(i.now, i.scheduledAt) : Infinity;
  if (hoursLeft >= r.rescheduleHours) return { outcome: 'free', reason: `Free to change until ${r.rescheduleHours} hours before.` };
  return { outcome: 'team_decides', reason: 'It is close to the time. Our team will help you.' };
}

// ── 4. Customer unavailable, or the service stops ────────────────────────────────────────────────────────────────

export interface NoShowInput { service: Service; mode: PayMode; paid: number }

/** The partner waited and the customer was not there (4.3). */
export function customerUnavailable(i: NoShowInput, r: AppRules = appRules()): Decision {
  if (i.service === 'grooming' && i.mode === 'online') {
    const refund = round2((i.paid * r.noShowRefundPct) / 100);
    const kept = round2(i.paid - refund);
    return mk({ outcome: kept > 0 ? 'fee' : 'free', fee: kept, refund, partnerPay: Math.min(r.partnerCancelPay, kept), countsAsLate: true,
      reason: `Nobody was available, so ${r.noShowRefundPct}% is refunded.` });
  }
  // Pay after service. Walks use the walker-arrived fee (C3).
  const fee = i.service === 'grooming' ? r.noShowVisitFee : r.walkArrivedFee;
  const partner = i.service === 'grooming' ? Math.min(r.partnerCancelPay, fee) : fee;
  return mk({ outcome: 'fee', fee, feeOnNextBooking: true, partnerPay: partner, partnerPayWhenCollected: true, countsAsLate: true,
    reason: `Nobody was available, so a ₹${fee} visit fee is added to the next booking.` });
}

export type StopKind = 'unsafe_pet' | 'pet_unwell' | 'customer_request';

export interface StopInput {
  kind: StopKind;
  mode: PayMode;
  paid: number;
  total: number;
  /** The value of the work done. Entered by the desk (C7). Used only for "customer_request". */
  workDone?: number;
}

/** A service stops partway (4.4, 4.5, 4.6; partner pay 10.2, 10.3). */
export function serviceStopped(i: StopInput): Decision {
  if (i.kind === 'unsafe_pet' || i.kind === 'pet_unwell') {
    // Nothing to pay. Full refund. Nothing is collected, so the partner is not paid for it (10.2).
    return mk({ outcome: 'free', refund: round2(i.paid), couponBack: true, pointsBack: true,
      reason: i.kind === 'unsafe_pet' ? 'The pet was not safe to handle, so there is no charge.' : 'The pet became unwell, so there is no charge.' });
  }
  const work = Math.max(0, Math.min(i.workDone ?? 0, i.total));
  const charged = round2(work);
  if (i.mode === 'online') {
    return mk({ outcome: charged > 0 ? 'fee' : 'free', fee: charged, refund: round2(Math.max(0, i.paid - charged)), partnerPay: charged,
      reason: 'You pay for the work completed.' });
  }
  // Pay after service: the charge goes onto the next booking and the partner is paid once it is collected.
  return mk({ outcome: charged > 0 ? 'fee' : 'free', fee: charged, feeOnNextBooking: charged > 0, partnerPay: charged, partnerPayWhenCollected: charged > 0,
    reason: 'You pay for the work completed.' });
}

// ── 5. The partner withdraws, or does not come ───────────────────────────────────────────────────────────────────

/** Reasons that carry no penalty (5.3). The rest are penalised when late or frequent. */
export const NO_PENALTY_WITHDRAW_REASONS = ['unsafe_pet_or_premises'] as const;
/** What a partner can pick when giving a job back (5.3). Only the first carries no penalty. */
export const PARTNER_WITHDRAW_REASONS: { code: string; label: string }[] = [
  { code: 'unsafe_pet_or_premises', label: 'Unsafe pet or premises' },
  { code: 'unwell', label: 'I am unwell' },
  { code: 'vehicle_breakdown', label: 'Vehicle breakdown' },
  { code: 'emergency', label: 'Family or personal emergency' },
  { code: 'other', label: 'Something else' },
];
/** What a partner can pick when stopping a job that has started (4.4 to 4.6). */
export const PARTNER_STOP_REASONS: { code: StopKind; label: string }[] = [
  { code: 'unsafe_pet', label: 'The pet is aggressive or unsafe' },
  { code: 'pet_unwell', label: 'The pet became unwell' },
  { code: 'customer_request', label: 'The customer asked me to stop' },
];

export interface WithdrawInput {
  scheduledAt: Date | null;
  now: Date;
  reason: string;
  /** How many times this partner withdrew in the last `partnerOftenDays` days, before this one. */
  recentWithdrawals: number;
}

export interface WithdrawDecision {
  /** in_app = the partner can do it in the app. call_team = too late for the app. */
  how: 'in_app' | 'call_team';
  penalty: number;
  /** Next step for the booking: ask the customer first (5.4). */
  next: 'ask_customer';
  reason: string;
}

export function partnerWithdraw(i: WithdrawInput, r: AppRules = appRules()): WithdrawDecision {
  const hoursLeft = i.scheduledAt ? hoursBetween(i.now, i.scheduledAt) : Infinity;
  const late = hoursLeft < r.partnerWithdrawHours;
  const often = i.recentWithdrawals + 1 >= r.partnerOftenCount; // C6: this one counts too
  const excused = (NO_PENALTY_WITHDRAW_REASONS as readonly string[]).includes(i.reason);
  const penalty = !excused && (late || often) ? r.partnerPenalty : 0;
  return {
    how: late ? 'call_team' : 'in_app', penalty, next: 'ask_customer',
    reason: excused ? 'Unsafe pet or premises: no penalty.' : penalty ? (late ? 'Withdrawing less than ' + r.partnerWithdrawHours + ' hours before.' : 'Withdrawing often.') : 'No penalty.',
  };
}

/** The partner is late: past this many minutes the customer may cancel free with a full refund (5.6). */
export function partnerLate(i: { scheduledAt: Date | null; now: Date; paid: number; arrived: boolean }, r: AppRules = appRules()): Decision & { available: boolean } {
  const late = !i.arrived && !!i.scheduledAt && minsBetween(i.scheduledAt, i.now) >= r.partnerLateMins;
  if (!late) return { ...mk({ outcome: 'not_allowed', reason: 'Your partner is not late yet.' }), available: false };
  return { ...freeAndFull(i.paid, `Your partner is more than ${r.partnerLateMins} minutes late, so you can cancel free.`, true), available: true };
}

/** The desk waives the charge for an emergency (7.3): nothing charged, everything back, no proof needed. */
export function waivedCancel(paid: number, emergency: string): Decision {
  const label = emergency.replace(/_/g, ' ');
  return freeAndFull(paid, `The charge was waived by our team (${label}).`);
}

/** Cancelled by the partner or by Wag & Tails: a full refund and everything back (9.3, 9.4). */
export function cancelledByUs(paid: number): Decision {
  return freeAndFull(paid, 'We are sorry. This booking was cancelled by us, so you get a full refund.', true);
}

// ── 6. Nobody accepts ────────────────────────────────────────────────────────────────────────────────────────────

export interface NoPartnerPlan {
  /** When to tell the customer nobody has accepted yet. null = not applicable. */
  warnAt: Date | null;
  /** When the request closes by itself. null = it does not close. */
  closeAt: Date | null;
  /** What happens at `closeAt` (or, for grooming, at the appointment time). */
  atEnd: 'close_and_tell_customer' | 'team_calls_customer';
  /** For grooming: the time the desk should start calling the customer. */
  deskCallAt: Date | null;
}

export function noPartnerPlan(i: { service: Service; walkKind?: 'now' | 'later'; createdAt: Date; scheduledAt: Date | null }, r: AppRules = appRules()): NoPartnerPlan {
  const at = (d: Date | null, ms: number) => (d ? new Date(d.getTime() - ms) : null);
  if (i.service === 'walking') {
    if ((i.walkKind ?? 'later') === 'now') {
      return { warnAt: null, closeAt: new Date(i.createdAt.getTime() + r.walkNowSearchMins * 60_000), atEnd: 'close_and_tell_customer', deskCallAt: null }; // 6.1
    }
    return { warnAt: at(i.scheduledAt, r.walkLaterWarnHours * 3_600_000), closeAt: at(i.scheduledAt, r.walkLaterCloseMins * 60_000), atEnd: 'close_and_tell_customer', deskCallAt: null }; // 6.2, 6.3
  }
  // Grooming: warn 4 hours before; at the appointment time the team calls to agree a new time (6.4, 6.5).
  return { warnAt: at(i.scheduledAt, r.groomingWarnHours * 3_600_000), closeAt: null, atEnd: 'team_calls_customer', deskCallAt: i.scheduledAt };
}

// ── 1.7. Repeated late cancellations ─────────────────────────────────────────────────────────────────────────────

/** True when "pay after service" should be switched off for this customer (1.7, C1). `lateTimes` = dates of late cancels and no-shows. */
export function mustPayOnline(lateTimes: Date[], now: Date, r: AppRules = appRules()): boolean {
  const from = now.getTime() - r.lateCancelDays * 86_400_000;
  return lateTimes.filter((t) => t.getTime() >= from && t.getTime() <= now.getTime()).length >= r.lateCancelLimit;
}

// ── 7. Waivers ───────────────────────────────────────────────────────────────────────────────────────────────────

export const WAIVER_EMERGENCIES = ['pet_illness_or_death', 'family_medical_emergency', 'natural_disaster_or_curfew'] as const;
export const WAIVER_ROLES = ['owner', 'manager', 'booking_desk'] as const;
export const TEAM_CANCEL_REASONS = [
  'no_partner_available', 'partner_emergency', 'weather_or_traffic', 'unsafe_pet_or_premises', 'duplicate_booking', 'suspected_misuse',
] as const;
/** Reasons offered to customers when they cancel (12.1, C10). */
export const CUSTOMER_CANCEL_REASONS = [
  'Plans changed', 'Pet is unwell', 'Booked by mistake', 'Found another groomer or walker', 'Price', 'Other',
] as const;

/** Who may waive a charge, and whether an emergency needs proof (7.2, 7.3: no proof). */
export function canWaive(role: string, emergency?: string): { allowed: boolean; proofRequired: false } {
  const ok = (WAIVER_ROLES as readonly string[]).includes(role);
  return { allowed: ok && (emergency === undefined || (WAIVER_EMERGENCIES as readonly string[]).includes(emergency)), proofRequired: false };
}

// ── 8. Refunds ───────────────────────────────────────────────────────────────────────────────────────────────────

/** The words shown to the customer about when a refund arrives (8.3). */
export function refundTimingText(r: AppRules = appRules()): string {
  const days = r.refundDaysMin === r.refundDaysMax ? `${r.refundDaysMin} days` : `${r.refundDaysMin}-${r.refundDaysMax} days`;
  return `Payment will be credited to the original payment method within ${days}.`;
}

/** Every refund waits for the team to approve it (8.2), goes to the original payment method (8.1) and loses nothing to charges (8.4). */
export const REFUND_RULES = { destination: 'original_payment_method', needsApproval: true, deductProcessingCharge: false, cashRefundVia: 'upi' } as const;

// ── 11. Store orders ─────────────────────────────────────────────────────────────────────────────────────────────

const ORDER_CANCELLABLE = ['placed', 'packed'];

export interface OrderCancelInput { status: string; paidOnline: boolean; paid: number }
export interface OrderCancelDecision {
  allowed: boolean;
  /** Whole order only (11.3). */
  wholeOrderOnly: true;
  refund: number;
  needsApproval: boolean;
  reason: string;
}

/** A customer may cancel in the app until the order is dispatched (11.1, 11.2). */
export function cancelOrder(i: OrderCancelInput): OrderCancelDecision {
  const allowed = ORDER_CANCELLABLE.includes(i.status);
  return {
    allowed, wholeOrderOnly: true,
    refund: allowed && i.paidOnline ? round2(i.paid) : 0,
    needsApproval: allowed && i.paidOnline,
    reason: allowed ? 'Your order has not been dispatched yet.' : 'This order has already been dispatched, so it cannot be cancelled.',
  };
}

/** Cash on delivery is switched off after this many refused orders (11.5). */
export function codAllowed(refusedCount: number, r: AppRules = appRules()): boolean {
  return refusedCount < r.codRefusalLimit;
}
