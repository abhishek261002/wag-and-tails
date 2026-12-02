import { useEffect, useState } from 'react';
import { wagApi } from './api';

export interface FeeLine { label: string; price: number }

/** Charges from earlier cancellations that will be added to the next bill, and whether pay-after is switched off. */
export function useOwedFees() {
  const [state, setState] = useState<{ lines: FeeLine[]; total: number; mustPayOnline: boolean }>({ lines: [], total: 0, mustPayOnline: false });
  useEffect(() => {
    let live = true;
    wagApi.website.myFees().then((f) => { if (live) setState(f); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return state;
}
