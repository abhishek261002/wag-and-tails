import { useCallback, useEffect, useRef, useState } from 'react';

/** For a "Try again" button: `retrying` is true while the new request is on its way, so the placeholder can come back. */
export function useRetry(refresh: () => Promise<unknown>) {
  const [retrying, setRetrying] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const retry = useCallback(() => {
    setRetrying(true);
    refresh().finally(() => { if (alive.current) setRetrying(false); });
  }, [refresh]);
  return { retrying, retry };
}
