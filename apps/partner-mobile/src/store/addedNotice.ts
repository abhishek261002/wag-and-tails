import { create } from 'zustand';

export interface AddedItem {
  productId: string;
  productName: string;
  variantName: string | null;
  imageUrl: string | null;
}

interface AddedNotice {
  /** What was just put in the cart. `at` changes on every add, which restarts the bar's timer. */
  item: (AddedItem & { at: number }) | null;
  show: (item: AddedItem) => void;
  hide: () => void;
}

/** What the "Added to cart" bar on the store page is currently saying. */
export const useAddedNotice = create<AddedNotice>((set) => ({
  item: null,
  show: (item) => set({ item: { ...item, at: Date.now() } }),
  hide: () => set({ item: null }),
}));
