import { create } from 'zustand';
import type { GroomingPackage, AddOn, Pet } from '@wag/shared-types';

export interface BookingDraft {
  petId: string | null;
  pet: Pet | null;
  packageId: string | null;
  package: GroomingPackage | null;
  addOnIds: string[];
  addOns: AddOn[];
  scheduledAt: string | null;
  addressId: string | null;
  addressLine: string | null;
  notes: string;
  couponCode: string | null;
  discount: number;
  paymentMethod: 'upi' | 'card' | 'cash_after_service';
  assignmentMode: 'any' | 'specific';
  requestedPartnerId: string | null;
  requestedPartnerName: string | null;
  requestedPartnerDiscountPct: number | null;
  /** Website connected: the website city of the chosen address, and whether to pay partly with points. */
  cityId: string | null;
  cityName: string | null;
  usePoints: boolean;
}

interface WalkDraft {
  petId: string | null;
  pet: Pet | null;
  durationMinutes: 30 | 45 | 60;
  scheduleNow: boolean;
  scheduledAt: string | null;
  addressId: string | null;
  addressLine: string | null;
  couponCode: string | null;
  discount: number;
  paymentMethod: 'upi' | 'card' | 'cash_after_service';
  assignmentMode: 'any' | 'specific';
  requestedPartnerId: string | null;
  requestedPartnerName: string | null;
  requestedPartnerDiscountPct: number | null;
}

interface BookingStore {
  groomingDraft: BookingDraft;
  walkDraft: WalkDraft;
  updateGroomingDraft: (updates: Partial<BookingDraft>) => void;
  updateWalkDraft: (updates: Partial<WalkDraft>) => void;
  resetGroomingDraft: () => void;
  resetWalkDraft: () => void;
}

const defaultGroomingDraft: BookingDraft = {
  petId: null, pet: null, packageId: null, package: null,
  addOnIds: [], addOns: [], scheduledAt: null, addressId: null,
  addressLine: null, notes: '', couponCode: null, discount: 0,
  paymentMethod: 'upi',
  assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null,
  cityId: null, cityName: null, usePoints: false,
};

const defaultWalkDraft: WalkDraft = {
  petId: null, pet: null, durationMinutes: 30,
  scheduleNow: true, scheduledAt: null, addressId: null,
  addressLine: null, couponCode: null, discount: 0,
  // Walks have no online payment step: the customer pays the walker when the walk is done.
  paymentMethod: 'cash_after_service',
  assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null,
};

export const useBookingStore = create<BookingStore>((set) => ({
  groomingDraft: defaultGroomingDraft,
  walkDraft: defaultWalkDraft,
  updateGroomingDraft: (updates) =>
    set((s) => ({ groomingDraft: { ...s.groomingDraft, ...updates } })),
  updateWalkDraft: (updates) =>
    set((s) => ({ walkDraft: { ...s.walkDraft, ...updates } })),
  resetGroomingDraft: () => set({ groomingDraft: defaultGroomingDraft }),
  resetWalkDraft: () => set({ walkDraft: defaultWalkDraft }),
}));
