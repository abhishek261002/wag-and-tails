import { useEffect, useRef } from 'react';
import { connectivity } from '@wag/api-client';

/** Runs `go` when the connection returns, so the screen fills itself in without a pull. */
export function useBackOnline(go: () => void) {
  const ref = useRef(go);
  ref.current = go;
  useEffect(() => {
    let was = connectivity.isOffline();
    return connectivity.subscribe(() => {
      const now = connectivity.isOffline();
      if (was && !now) ref.current();
      was = now;
    });
  }, []);
}
