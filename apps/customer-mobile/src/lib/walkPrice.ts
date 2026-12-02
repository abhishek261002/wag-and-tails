import { useCallback, useEffect, useState } from 'react';
import { wagApi } from './api';

/** The price of a walk of this length. `null` while loading or when it could not be loaded. */
export function useWalkPrice(durationMinutes: number) {
  const [prices, setPrices] = useState<Record<number, number> | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    wagApi.client.get<any[]>('/walking/pricing')
      .then((rows) => setPrices(Object.fromEntries(rows.map((p: any) => [p.durationMinutes, Number(p.price)]))))
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  return { price: prices?.[durationMinutes] ?? null, loaded: prices !== null, failed, retry: load };
}
