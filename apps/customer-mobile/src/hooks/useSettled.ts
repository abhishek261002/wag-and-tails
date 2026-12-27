import { useEffect, useState } from 'react';

/** False while a pushed screen is still sliding in: heavy things (a map) start after it, so the slide never stutters. */
export function useSettled(ms = 380) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return settled;
}
