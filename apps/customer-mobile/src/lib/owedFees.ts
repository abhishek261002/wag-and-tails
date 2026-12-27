import { useEffect, useState } from 'react';
import { wagApi } from './api';
import { peekCached, putCached, warmCached } from './cached';

export interface FeeLine { label: string; price: number }
interface Fees { lines: FeeLine[]; total: number; mustPayOnline: boolean }

const KEY = 'owed-fees';
/** Money: only a very recent answer is shown again, and it is asked for once more all the same. */
const FRESH_MS = 5 * 60_000;
/** A bill never waits longer than this for the answer. */
const PATIENCE_MS = 2500;
const NONE: Fees = { lines: [], total: 0, mustPayOnline: false };

const fetchFees = async () => ({ at: Date.now(), fees: await wagApi.website.myFees() as Fees });
const remembered = () => {
  const c = peekCached<{ at: number; fees: Fees }>(KEY);
  return c && Date.now() - c.at < FRESH_MS ? c.fees : null;
};

/** Asks ahead of time, so the checkout opens with the full total. */
export const warmOwedFees = () => { if (!remembered()) warmCached(KEY, fetchFees); };

/**
 * Charges from earlier cancellations that will be added to the next bill, and whether pay-after is switched off.
 * `known` is false until the server has answered: a total shown before that could still go up.
 */
export function useOwedFees(): Fees & { known: boolean } {
  const [state, setState] = useState<Fees & { known: boolean }>(() => {
    const f = remembered();
    return { ...(f ?? NONE), known: !!f };
  });
  useEffect(() => {
    let live = true;
    const settle = (f?: Fees) => {
      if (live) setState((cur) => { const next = { ...cur, ...f, known: true }; return JSON.stringify(next) === JSON.stringify(cur) ? cur : next; });
    };
    const t = setTimeout(() => settle(), PATIENCE_MS);
    fetchFees().then((r) => { putCached(KEY, r); settle(r.fees); }).catch(() => settle());
    return () => { live = false; clearTimeout(t); };
  }, []);
  return state;
}
