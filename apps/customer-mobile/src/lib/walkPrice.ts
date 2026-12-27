import { useCallback, useEffect, useState } from 'react';
import { wagApi } from './api';

type Prices = Record<number, number>;
/** A price is only shown from memory for a few minutes; after that the screen waits for today's answer. */
const FRESH_MS = 5 * 60_000;
let last: { at: number; prices: Prices } | null = null;
const remembered = () => (last && Date.now() - last.at < FRESH_MS ? last.prices : null);

async function fetchPrices(): Promise<Prices> {
  const rows = await wagApi.client.get<any[]>('/walking/pricing');
  last = { at: Date.now(), prices: Object.fromEntries(rows.map((p: any) => [p.durationMinutes, Number(p.price)])) };
  return last.prices;
}

/** Asks for the prices ahead of time, so the next screen opens with them. Never throws. */
export function warmWalkPrices() {
  if (!remembered()) fetchPrices().catch(() => {});
}

/** The price of every walk length. `prices` is null while loading or when they could not be loaded. */
export function useWalkPrices() {
  const [prices, setPrices] = useState<Prices | null>(remembered);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    fetchPrices()
      .then((p) => setPrices((cur) => (cur && JSON.stringify(cur) === JSON.stringify(p) ? cur : p)))
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  return { prices, loaded: prices !== null, failed, retry: load };
}

/** The price of a walk of this length. `null` while loading or when it could not be loaded. */
export function useWalkPrice(durationMinutes: number) {
  const { prices, loaded, failed, retry } = useWalkPrices();
  return { price: prices?.[durationMinutes] ?? null, loaded, failed, retry };
}
