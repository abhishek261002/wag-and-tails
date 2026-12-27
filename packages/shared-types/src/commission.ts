// Commission, partner discounts and dues. Percentages are the company's share unless noted.

export interface DuesStatus {
  /** Commission currently owed to the company (INR). Negative means the partner is in credit. */
  due: number;
  limit: number;
  /** Company share of each job, percent (30 means a 70/30 split). */
  commissionPct: number;
  /** Partner share of each job, percent. */
  partnerPct: number;
  /** True once due >= limit: no jobs are shown and claiming is refused until dues are paid. */
  blocked: boolean;
  /** True from 80% of the limit, before blocking. */
  warning: boolean;
  remaining: number;
}

export interface EarningsJob {
  bookingId: string;
  type: 'grooming' | 'walking';
  petName: string;
  completedAt: string | null;
  total: number;
  paymentMethod: string | null;
  commissionPct: number | null;
  commissionAmount: number | null;
  yourShare: number | null;
  discountAmount: number;
  discountSource: 'coupon' | 'partner' | 'stacked' | null;
  /** The partner's own discount, and the part of it that came out of the partner's share. */
  partnerDiscountAmount?: number;
  partnerFundedAmount?: number;
}

/** One finished job in the earnings screens. `yourShare` is what the partner earned from it. */
export interface EarningsItem {
  bookingId: string;
  type: 'grooming' | 'walking';
  /** "Full Grooming Package · Bruno" or "30 min walk · Bruno". */
  title: string;
  petName: string;
  completedAt: string | null;
  total: number;
  yourShare: number;
  commissionPct: number | null;
  /** The company's part of this job. */
  companyShare: number;
  paymentMethod: string | null;
  /** Discount the company paid for, and discount the partner paid for. */
  companyDiscount: number;
  partnerDiscount: number;
}

/** One week (Monday to Sunday, India time) of earnings, for the chart and the week's job list. */
export interface EarningsWeek {
  /** `offset` 0 is this week, -1 last week, and so on. */
  offset: number;
  /** First and last day, as YYYY-MM-DD in India time. */
  weekStart: string;
  weekEnd: string;
  type: 'grooming' | 'walking';
  /** Earned in this week for each kind of job, so the Grooming / Walking tabs can show their amounts. */
  typeTotals: { grooming: number; walking: number };
  total: number;
  jobCount: number;
  avgPerJob: number;
  /** Seven days, Monday first. */
  days: Array<{ date: string; amount: number; jobs: number }>;
  jobs: EarningsItem[];
  /** False for weeks before the partner's first finished job, so the app can stop the back arrow. */
  hasEarlier: boolean;
}

/** All finished jobs, newest first, a page at a time. */
export interface EarningsJobsPage {
  type: 'all' | 'grooming' | 'walking';
  month: string | null;
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** For the chosen type (all months): total earned, number of jobs, and the first job's date. */
  totalEarned: number;
  totalJobs: number;
  since: string | null;
  /** For the chosen type: one line per month (newest first), used for the headers and the month filter. */
  months: Array<{ month: string; jobs: number; earned: number }>;
  items: EarningsItem[];
}

export interface DuesPayOrder {
  commissionPaymentId: string;
  providerOrderId: string;
  payer?: { contact: string; email: string; name: string };
  amount: number;
  /** Provider public key for the checkout SDK; null with the development mock provider. */
  keyId: string | null;
}

export type PartnerDiscountStatus = 'active' | 'inactive';

export interface PartnerDiscount {
  id: string;
  partnerId: string;
  percent: string | number;
  startsAt: string;
  endsAt: string;
  status: PartnerDiscountStatus;
  note: string | null;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  type: 'commission_due' | 'commission_paid' | 'payout_offset' | 'adjustment';
  amount: number;
  note: string | null;
  createdAt: string;
}

export interface PlatformSettings {
  defaultCommissionPct: number;
  commissionLimit: number;
  maxPartnerDiscountPct: number;
}

/** Everything the staff/admin partner page shows about a partner's money. */
export interface PartnerMoneyOverview {
  /** Partner-specific company share; null = platform default. */
  commissionPct: number | null;
  commissionLimitOverride: number | null;
  effective: DuesStatus;
  defaults: PlatformSettings;
  activeDiscount: PartnerDiscount | null;
  discounts: PartnerDiscount[];
  ledger: LedgerEntry[];
}
