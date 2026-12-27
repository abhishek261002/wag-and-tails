import type { AddOn, GroomingPackage } from '@wag/shared-types';
import type { WebsiteQuote } from '@wag/api-client';
import { wagApi } from './api';
import { peekCached, warmCached } from './cached';
import type { BookingDraft } from '../store/booking.store';

/** Labels for the progress bar. With the website connected the address is chosen right after the pet. */
export const groomingSteps = (websiteConnected: boolean) => [websiteConnected ? 'Pet & address' : 'Pet', 'Package', 'Time', 'Checkout'];

interface Chosen {
  package: GroomingPackage | null;
  addOns: AddOn[];
}

/** List price of what is chosen so far. Coupons and the website's final quote come at review. */
export const groomingTotal = (d: Chosen) => Number(d.package?.price ?? 0) + d.addOns.reduce((s, a) => s + Number(a.price), 0);

export const groomingSummary = (d: Chosen) => {
  const extras = d.addOns.length;
  return `${d.package?.name ?? 'Package'}${extras ? ` and ${extras} extra${extras === 1 ? '' : 's'}` : ''}`;
};

/** Packages carry this pet's tags and the city's prices, so each pair is remembered on its own. */
export const packagesKey = (petId?: string | null, city?: string | null) => (petId || city ? `packages:${petId ?? ''}:${city ?? ''}` : 'packages');
export const fetchPackages = (petId?: string | null, city?: string | null) => wagApi.bookings.getPackages(petId ?? undefined, city ?? undefined);
export const ADD_ONS_KEY = 'add-ons';
export const fetchAddOns = () => wagApi.bookings.getAddOns();

/** Called when the pet (and city) is known, so the package screen slides in already filled. */
export function warmPackages(petId?: string | null, city?: string | null) {
  const key = packagesKey(petId, city);
  if (peekCached(key) === undefined) warmCached(key, () => fetchPackages(petId, city));
  if (peekCached(ADD_ONS_KEY) === undefined) warmCached(ADD_ONS_KEY, fetchAddOns);
}

// The website's price for the draft. Asked for on the note screen, so the review page opens with its real total.
// The website still checks the total when the booking is made.
const QUOTE_FRESH_MS = 60_000;
let recent: { key: string; at: number; quote: WebsiteQuote } | null = null;

export const quoteInput = (d: BookingDraft, couponCode: string | null, usePoints: boolean) => ({
  packageId: d.packageId!, addressId: d.addressId!, cityId: d.cityId ?? undefined,
  couponCode: couponCode ?? undefined, usePoints, addOnIds: d.addOnIds, petId: d.petId ?? undefined,
  // The chosen partner's own discount comes off first (only when the customer picked that partner).
  partnerId: d.assignmentMode === 'specific' ? d.requestedPartnerId ?? undefined : undefined,
});
type QuoteInput = ReturnType<typeof quoteInput>;

export async function fetchQuote(input: QuoteInput) {
  const quote = await wagApi.website.quote(input);
  recent = { key: JSON.stringify(input), at: Date.now(), quote };
  return quote;
}
/** The price of exactly this draft, if it was asked for in the last minute. */
export const recentQuote = (input: QuoteInput) => (recent && recent.key === JSON.stringify(input) && Date.now() - recent.at < QUOTE_FRESH_MS ? recent.quote : null);
export const forgetQuote = () => { recent = null; };
