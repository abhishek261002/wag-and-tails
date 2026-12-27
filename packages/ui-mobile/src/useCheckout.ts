import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartLine } from './cart';
import { offerBlocker, type CouponOffer, type QuoteTotals } from './bill';

export interface CheckoutAddress {
  id: string;
  label: string;
  line1: string;
  line2?: string | null;
  city: string;
  pincode: string;
  isDefault?: boolean;
}

export interface CheckoutQuote extends QuoteTotals {
  discount: number;
  couponError: string;
  cod: boolean;
  woo: boolean;
  offers?: CouponOffer[];
}

interface Options<Q extends CheckoutQuote> {
  loadAddresses: () => Promise<CheckoutAddress[]>;
  getQuote: (addressId: string, couponCode?: string) => Promise<Q>;
  lines: CartLine[];
  /** True while cart changes are still on their way to the server. */
  saving: boolean;
  /** The addresses the phone already knows, so the page opens with one in place while the real list loads. */
  initialAddresses?: CheckoutAddress[];
  /** An applied coupon stopped being valid (for example after the cart changed). */
  onCouponDropped?: (code: string, reason: string) => void;
}

/** Why a coupon was refused: for a listed one, the same words as on its card; else the shop's own message. */
const refusal = (quote: CheckoutQuote, code: string): string => {
  const listed = quote.offers?.find((o) => o.code.toUpperCase() === code.toUpperCase());
  return listed && !listed.eligible ? offerBlocker(listed) : quote.couponError;
};

const firstChoice = (list: CheckoutAddress[]) => (list.find((a) => a.isDefault) ?? list[0])?.id ?? null;

const messageOf = (err: any): string => {
  const message = err?.response?.data?.message ?? err?.message;
  return typeof message === 'string' && message ? message : 'Could not work out the total. Please try again.';
};

/**
 * What a checkout screen needs: the saved addresses and the chosen one, and the shop's price for that address, cart
 * and coupon. A price is only handed out while it still matches all three, so an old total is never charged.
 */
export function useCheckout<Q extends CheckoutQuote>({ loadAddresses, getQuote, lines, saving, initialAddresses, onCouponDropped }: Options<Q>) {
  const calls = useRef({ loadAddresses, getQuote, onCouponDropped });
  calls.current = { loadAddresses, getQuote, onCouponDropped };

  const [addresses, setAddresses] = useState<CheckoutAddress[] | null>(initialAddresses ?? null);
  const [addressesFailed, setAddressesFailed] = useState(false);
  const [addressId, setAddressId] = useState<string | null>(() => firstChoice(initialAddresses ?? []));
  // Until the customer picks one, the first real list decides: the remembered one may have an old default.
  const picked = useRef(false);
  const known = useRef<Set<string> | null>(null);

  /** Call whenever the screen comes into view: an address added meanwhile is picked straight away. */
  const reloadAddresses = useCallback(async () => {
    try {
      const list = await calls.current.loadAddresses();
      const before = known.current;
      const added = before ? list.filter((a) => !before.has(a.id)) : [];
      known.current = new Set(list.map((a) => a.id));
      setAddresses(list);
      setAddressesFailed(false);
      setAddressId((current) => {
        if (added.length) return added[added.length - 1]!.id;
        if (current && (before || picked.current) && list.some((a) => a.id === current)) return current;
        return firstChoice(list);
      });
    } catch {
      setAddressesFailed(true);
    }
  }, []);

  const [coupon, setCoupon] = useState<string | null>(null);
  const couponRef = useRef<string | null>(null);
  const keepCoupon = (code: string | null) => {
    couponRef.current = code;
    setCoupon(code);
  };
  const [applying, setApplying] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ base: string; version: number; quote: Q } | null>(null);
  const [failure, setFailure] = useState<{ base: string; version: number; message: string } | null>(null);
  // Only the newest price request may update the screen.
  const sequence = useRef(0);

  const cartKey = lines.map((l) => `${l.productId}:${l.variantId ?? ''}:${l.quantity}:${l.unitPrice}`).join('|');
  const base = addressId && cartKey && !saving ? `${addressId}#${cartKey}` : null;

  useEffect(() => {
    if (!base || !addressId) return;
    const mine = ++sequence.current;
    const sent = couponRef.current;
    setApplying(null);
    calls.current.getQuote(addressId, sent ?? undefined).then(
      (quote) => {
        if (mine !== sequence.current) return;
        if (sent && quote.couponError) {
          keepCoupon(null);
          calls.current.onCouponDropped?.(sent, refusal(quote, sent));
        }
        setResult({ base, version, quote });
        setFailure(null);
      },
      (err) => {
        if (mine === sequence.current) setFailure({ base, version, message: messageOf(err) });
      },
    );
  }, [base, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const quote = result && result.base === base && result.version === version ? result.quote : null;
  const quoteError = failure && failure.base === base && failure.version === version ? failure.message : '';

  /** Resolves to '' when the coupon was applied, else the shop's reason for refusing it. */
  const applyCoupon = async (raw: string): Promise<string> => {
    const code = raw.trim().toUpperCase();
    if (!code) return '';
    if (!base || !addressId || !quote) return 'Please wait for the total, then try again.';
    const mine = ++sequence.current;
    setApplying(code);
    try {
      const next = await calls.current.getQuote(addressId, code);
      if (mine !== sequence.current) return '';
      if (next.couponError) return refusal(next, code);
      keepCoupon(code);
      setResult({ base, version, quote: next });
      return '';
    } catch (err) {
      return mine === sequence.current ? messageOf(err) : '';
    } finally {
      if (mine === sequence.current) setApplying(null);
    }
  };

  const refreshQuote = () => setVersion((v) => v + 1);
  const removeCoupon = () => {
    keepCoupon(null);
    refreshQuote();
  };

  const quoting = !!addressId && !!lines.length && !quote && !quoteError;
  const selectAddress = (id: string) => { picked.current = true; setAddressId(id); };

  return {
    addresses,
    addressesFailed,
    address: addresses?.find((a) => a.id === addressId) ?? null,
    selectAddress,
    reloadAddresses,
    quote,
    /** The last price, kept on screen while a new one is worked out. Never charge this: use `quote`. */
    shownQuote: quote ?? (quoting && result ? result.quote : null),
    /** The listed coupons stay on screen while the order is priced again. */
    offers: (result && (result.base === base || quoting) ? result.quote.offers : undefined) ?? [],
    quoteError,
    quoting,
    refreshQuote,
    coupon,
    applying,
    applyCoupon,
    removeCoupon,
  };
}
