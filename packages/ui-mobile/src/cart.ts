import { useSyncExternalStore } from 'react';

/** Most the server accepts for one cart line. */
export const MAX_PER_LINE = 20;

export interface CartLine {
  id: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  /** Printed price of one unit; older servers do not send it. */
  mrp?: number;
}

interface ServerCart {
  items: CartLine[];
}

export interface CartApi {
  getCart(): Promise<ServerCart>;
  addToCart(productId: string, quantity: number, variantId?: string): Promise<ServerCart>;
  /** A quantity of 0 removes the line. */
  updateCartItem(cartItemId: string, quantity: number): Promise<ServerCart>;
}

export interface CartSnapshot {
  /** What to show: the server's lines with any change still on its way applied. */
  lines: CartLine[];
  /** Number of units in the cart (3 of one product counts as 3). */
  count: number;
  subtotal: number;
  /** True until the server has answered once. */
  loading: boolean;
  /** True while a change is still being saved. */
  saving: boolean;
}

/** What to show for a product that is being added, until the server sends its own line. */
export type CartPreview = Partial<Pick<CartLine, 'productName' | 'variantName' | 'imageUrl' | 'unitPrice' | 'mrp'>>;

const keyOf = (productId: string, variantId?: string | null) => `${productId}|${variantId ?? ''}`;

/**
 * One cart for the whole app, so the store grid, the product page and the cart always agree.
 * A tap shows at once; changes are then saved one at a time, in order, and rolled back if the server refuses.
 */
export function createCart(api: CartApi) {
  let server: CartLine[] = [];
  let loaded = false;
  // Quantities the customer has asked for that the server has not confirmed yet.
  const wanted = new Map<string, { productId: string; variantId?: string; quantity: number; preview?: CartPreview }>();
  let queue: Promise<unknown> = Promise.resolve();
  // Raised by reset() (sign-out): answers that arrive afterwards belong to the previous account and are dropped.
  let generation = 0;
  const listeners = new Set<() => void>();

  // Lines that did not change stay the same object, so a tap redraws one row and not the whole cart.
  let shown = new Map<string, CartLine>();
  // The same lines by product: a store card asks only for its own, and gets the same list back until they change.
  let byProduct = new Map<string, CartLine[]>();
  const NONE: CartLine[] = [];
  const keep = (next: CartLine) => {
    const key = keyOf(next.productId, next.variantId);
    const old = shown.get(key);
    return old && JSON.stringify(old) === JSON.stringify(next) ? old : next;
  };

  const build = (): CartSnapshot => {
    const seen = new Set<string>();
    const lines: CartLine[] = [];
    for (const line of server) {
      const key = keyOf(line.productId, line.variantId);
      seen.add(key);
      const quantity = wanted.get(key)?.quantity ?? line.quantity;
      if (quantity > 0) lines.push(keep({ ...line, quantity }));
    }
    // A product being added shows straight away, so its button turns into − 1 + on the tap.
    for (const [key, w] of wanted) {
      if (seen.has(key) || w.quantity <= 0) continue;
      lines.push(keep({
        id: `pending:${key}`, productId: w.productId, variantId: w.variantId ?? null, quantity: w.quantity,
        productName: '', variantName: null, imageUrl: null, unitPrice: 0, ...w.preview,
      }));
    }
    shown = new Map(lines.map((l) => [keyOf(l.productId, l.variantId), l]));
    const groups = new Map<string, CartLine[]>();
    for (const l of lines) {
      const group = groups.get(l.productId);
      if (group) group.push(l);
      else groups.set(l.productId, [l]);
    }
    for (const [id, group] of groups) {
      const old = byProduct.get(id);
      if (old && old.length === group.length && old.every((l, i) => l === group[i])) groups.set(id, old);
    }
    byProduct = groups;
    return {
      lines,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      subtotal: lines.reduce((s, l) => s + Number(l.unitPrice) * l.quantity, 0),
      loading: !loaded,
      saving: wanted.size > 0,
    };
  };
  let snapshot = build();
  const emit = () => {
    const next = build();
    // The cart is asked for on every return to a screen: when nothing changed, nothing is redrawn.
    if (next.loading === snapshot.loading && next.saving === snapshot.saving && next.lines.length === snapshot.lines.length && next.lines.every((l, i) => l === snapshot.lines[i])) return;
    snapshot = next;
    listeners.forEach((l) => l());
  };

  const enqueue = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job);
    queue = run.catch(() => undefined);
    return run;
  };

  const accept = (cart: ServerCart) => {
    // Rows keep their places: a product that jumped when its quantity changed would take the next tap meant for another.
    const place = new Map(server.map((l, i) => [keyOf(l.productId, l.variantId), i]));
    const rank = (l: CartLine) => place.get(keyOf(l.productId, l.variantId)) ?? place.size;
    server = [...cart.items].sort((a, b) => rank(a) - rank(b));
    loaded = true;
  };

  const save = async (key: string, mine: number) => {
    try {
      // Taps made while a request is running change `wanted`, so keep going until the server matches it.
      for (;;) {
        const want = wanted.get(key);
        if (!want || mine !== generation) return;
        const line = server.find((l) => keyOf(l.productId, l.variantId) === key);
        if (want.quantity === (line?.quantity ?? 0)) {
          wanted.delete(key);
          emit();
          return;
        }
        const cart = line
          ? await api.updateCartItem(line.id, want.quantity)
          : await api.addToCart(want.productId, want.quantity, want.variantId);
        if (mine !== generation) return;
        accept(cart);
        emit();
      }
    } catch (err) {
      if (mine !== generation) return;
      wanted.delete(key);
      // Show what is really in the cart now.
      try { accept(await api.getCart()); } catch { /* keep the last known cart */ }
      emit();
      throw err;
    }
  };

  const quantityOf = (productId: string, variantId?: string | null) => {
    const key = keyOf(productId, variantId);
    return wanted.get(key)?.quantity ?? server.find((l) => keyOf(l.productId, l.variantId) === key)?.quantity ?? 0;
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    linesOf: (productId: string) => byProduct.get(productId) ?? NONE,
    quantityOf,
    refresh() {
      const mine = generation;
      return enqueue(async () => {
        const cart = await api.getCart();
        if (mine !== generation) return;
        accept(cart);
        emit();
      });
    },
    setQuantity(productId: string, variantId: string | null | undefined, quantity: number, preview?: CartPreview) {
      const key = keyOf(productId, variantId);
      const mine = generation;
      wanted.set(key, { productId, variantId: variantId ?? undefined, quantity: Math.max(0, Math.min(MAX_PER_LINE, quantity)), preview: preview ?? wanted.get(key)?.preview });
      emit();
      return enqueue(() => save(key, mine));
    },
    /** Forget everything (sign-out), or reload after an order has emptied the cart. */
    reset() {
      generation += 1;
      server = [];
      loaded = false;
      wanted.clear();
      emit();
    },
  };
}

export type Cart = ReturnType<typeof createCart>;

export function useCart(cart: Cart): CartSnapshot {
  return useSyncExternalStore(cart.subscribe, cart.getSnapshot, cart.getSnapshot);
}

/** Number of units in the cart; the caller redraws only when it changes. */
export function useCartCount(cart: Cart): number {
  const read = () => cart.getSnapshot().count;
  return useSyncExternalStore(cart.subscribe, read, read);
}

/** One product's cart lines; the caller redraws only when they change, not on every cart change. */
export function useProductLines(cart: Cart, productId: string): CartLine[] {
  const read = () => cart.linesOf(productId);
  return useSyncExternalStore(cart.subscribe, read, read);
}

/** The message to show when the server refuses a cart change (for example "Only 3 left"). */
export function cartErrorMessage(err: any): string {
  const message = err?.response?.data?.message ?? err?.message;
  return typeof message === 'string' && message ? message : 'Could not update your cart. Please try again.';
}
