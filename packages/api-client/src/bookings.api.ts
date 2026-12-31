import type { ApiClient } from './client.js';
import type {
  GroomingBooking,
  WalkingBooking,
  GroomingPackage,
  AddOn,
  WalkPricing,
  CreateGroomingBookingInput,
  CreateWalkingBookingInput,
  BookingStatusHistory,
  PartnerOption,
  RouteResponse,
} from '@wag/shared-types';

/** A dog walk's path for the map: where it went, how far, and where the walker is now. */
export interface WalkTrack {
  bookingId: string;
  status: string;
  durationMinutes: number | null;
  startedAt: string | null;
  endedAt: string | null;
  distanceMeters: number;
  durationSeconds: number | null;
  home: { lat: number; lng: number } | null;
  current: { lat: number; lng: number; at: string } | null;
  points: { lat: number; lng: number; at: string }[];
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** What cancelling or moving a booking costs right now, with the words to show (from the server's one rule set). */
export interface BookingMoney {
  refund: { amount: number; status: 'pending' | 'processing' | 'paid' | 'rejected' | 'failed'; note: string | null; mode: string } | null;
  fee: { amount: number; status: 'owed' | 'applied' | 'kept' | 'waived'; kind: string } | null;
  timing: string;
}

export interface CancelQuote {
  outcome: 'free' | 'fee' | 'contact_team' | 'team_decides' | 'not_allowed';
  canCancel: boolean;
  fee: number;
  refund: number;
  paid: number;
  feeOnNextBooking: boolean;
  couponBack: boolean;
  couponCode: string | null;
  pointsBack: boolean;
  partnerLate: boolean;
  headline: string;
  body: string;
  refundNote: string | null;
  reasons: string[];
  lines: { label: string; value: string; kind?: 'bold' | 'fee' | 'back' }[];
  notes: { ok: boolean; text: string }[];
  reschedule: { outcome: 'free' | 'team_decides' | 'not_allowed'; hours: number };
  rescheduleBody: string;
}

/** The cancellation policy as sections of plain lines, built from the numbers the client set in the website panel. */
export interface CancellationPolicyText {
  sections: { title: string; lines: string[] }[];
}

export interface BookingFilters {
  type?: 'grooming' | 'walking';
  status?: string;
  /** live: a partner is being found or is on the job; upcoming: not finished; past: finished. */
  scope?: 'live' | 'upcoming' | 'past';
  petId?: string;
  from?: string;
  to?: string;
  /** Customers: only the next N days (Upcoming) or the last N days (Past). 7, 30, 60 or 90; leave out for no limit. */
  days?: 7 | 30 | 60 | 90;
  page?: number;
  pageSize?: number;
}

export interface AvailableCoupon {
  code: string;
  description: string;
  discountType: 'flat' | 'percent';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number | null;
  validUntil: string;
  eligible: boolean;
  /** Why it cannot be used right now; null when eligible. */
  reason: string | null;
  /** What it saves on this order (0 when not eligible). */
  discount: number;
}

export class BookingsApi {
  constructor(private client: ApiClient) {}

  // Partner cards for checkout: everyone eligible, past partners flagged and listed first.
  getPartnerOptions(params: { type: 'grooming' | 'walking'; petId: string; addressId: string; cityId?: string; at?: string; minutes?: number; packageId?: string }): Promise<PartnerOption[]> {
    return this.client.get('/bookings/partner-options', { params });
  }

  // After a chosen partner declined or did not answer: pick again (or fall back to "anyone").
  redispatch(bookingId: string, data: { assignmentMode: 'any' | 'specific'; requestedPartnerId?: string }): Promise<GroomingBooking | WalkingBooking> {
    return this.client.post(`/bookings/${bookingId}/redispatch`, data);
  }

  // The road route from the partner to the booking address. Partners get turn steps; customers get the line and ETA.
  // Partners pass their live position so the route starts exactly where they are.
  getRoute(bookingId: string, from?: { lat: number; lng: number }): Promise<RouteResponse> {
    return this.client.get(`/bookings/${bookingId}/route`, { params: from ? { fromLat: from.lat, fromLng: from.lng } : undefined });
  }

  // Catalogue
  /** With `city` (a website city's name or id) the prices are that city's website prices. */
  getPackages(petId?: string, city?: string): Promise<GroomingPackage[]> {
    const params: Record<string, string> = {};
    if (petId) params['petId'] = petId;
    if (city) params['city'] = city;
    return this.client.get('/grooming/packages', { params: Object.keys(params).length ? params : undefined });
  }

  getAddOns(): Promise<AddOn[]> {
    return this.client.get('/grooming/add-ons');
  }

  getWalkPricing(): Promise<WalkPricing[]> {
    return this.client.get('/walking/pricing');
  }

  /** The walk's path, distance and the walker's position (customer, walker or staff). */
  getWalkTrack(bookingId: string): Promise<WalkTrack> {
    return this.client.get(`/walking/${bookingId}/track`);
  }

  /** Free start times (ISO). With the website connected they come from its calendar; `bookingId` = moving that booking. */
  getAvailableSlots(packageId: string, date: string, addressId: string, opts: { cityId?: string; bookingId?: string } = {}): Promise<string[]> {
    return this.client.get('/grooming/slots', { params: { packageId, date, addressId, ...opts } });
  }

  /** Every start time of a day, booked ones included. A server that does not know about them sends the free ones only. */
  async getDaySlots(packageId: string, date: string, addressId: string, opts: { cityId?: string; bookingId?: string } = {}): Promise<{ at: string; free: boolean }[]> {
    const list = await this.client.get<unknown>('/grooming/slots', { params: { packageId, date, addressId, taken: 1, ...opts } });
    return Array.isArray(list) ? list.map((s) => (typeof s === 'string' ? { at: s, free: true } : (s as { at: string; free: boolean }))) : [];
  }

  // Booking creation
  createGroomingBooking(data: CreateGroomingBookingInput): Promise<GroomingBooking> {
    return this.client.post('/bookings/grooming', data);
  }

  createWalkingBooking(data: CreateWalkingBookingInput): Promise<WalkingBooking> {
    return this.client.post('/bookings/walking', data);
  }

  // Booking management
  list(filters?: BookingFilters): Promise<PaginatedResponse<GroomingBooking | WalkingBooking>> {
    return this.client.get('/bookings', { params: filters });
  }

  get(bookingId: string): Promise<GroomingBooking | WalkingBooking> {
    return this.client.get(`/bookings/${bookingId}`);
  }

  getHistory(bookingId: string): Promise<BookingStatusHistory[]> {
    return this.client.get(`/bookings/${bookingId}/history`);
  }

  reschedule(bookingId: string, scheduledAt: string, reason?: string): Promise<GroomingBooking> {
    return this.client.patch(`/bookings/${bookingId}/reschedule`, { scheduledAt, reason });
  }

  /** The customer's review of a completed booking, or null if not rated yet. */
  getReview(bookingId: string): Promise<{ rating: number; comment: string | null; createdAt: string } | null> {
    return this.client.get(`/bookings/${bookingId}/review`);
  }

  /** Rate the partner (1 to 5) once the booking is completed. One review per booking. */
  addReview(bookingId: string, review: { rating: number; comment?: string }): Promise<{ rating: number; comment: string | null; createdAt: string }> {
    return this.client.post(`/bookings/${bookingId}/review`, review);
  }

  /** The charge, refund and wording if the customer cancels this booking now, and whether they can move it. */
  cancelQuote(bookingId: string): Promise<CancelQuote> {
    return this.client.get(`/bookings/${bookingId}/cancel-quote`);
  }

  /** Where the money stands on a cancelled booking: the refund and any charge. */
  money(bookingId: string): Promise<BookingMoney> {
    return this.client.get(`/bookings/${bookingId}/money`);
  }

  /** After the groomer gave the job back: find someone else, pick a new time (then use reschedule), or cancel with a full refund. */
  chooseAfterWithdrawal(bookingId: string, choice: 'find_someone' | 'new_time' | 'cancel'): Promise<{ choice: string }> {
    return this.client.post(`/bookings/${bookingId}/withdrawal-choice`, { choice });
  }

  /** The cancellation policy text for the checkout screens. */
  cancellationPolicy(): Promise<CancellationPolicyText> {
    return this.client.get('/config/cancellation-policy');
  }

  cancel(bookingId: string, reason?: string): Promise<void> {
    return this.client.patch(`/bookings/${bookingId}/cancel`, { reason });
  }

  /** Coupons for the checkout screen: each with its saving for this order, or why it cannot be used. */
  availableCoupons(service: 'grooming' | 'walking' | 'store', orderValue: number, packageId?: string | null): Promise<AvailableCoupon[]> {
    return this.client.get('/coupons/available', { params: { service, orderValue, ...(packageId ? { packageId } : {}) } });
  }

  applyCoupon(code: string, service: string, orderValue: number, packageId?: string | null): Promise<{ discount: number; newTotal: number }> {
    return this.client.post('/coupons/apply', { couponCode: code, service, orderValue, ...(packageId ? { packageId } : {}) });
  }
}
