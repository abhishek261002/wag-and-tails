import { useCallback, useEffect, useState } from 'react';
import { wagApi } from './api';

let known: string[] | null = null;

/** The cities we operate in, as the website lists them. `cities` is null until they have loaded. */
export function useServiceCities() {
  const [cities, setCities] = useState<string[] | null>(known);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    setFailed(false);
    wagApi.maps.publicServiceCities().then((r) => {
      // Kept while the app is open, so the list is there at once the next time.
      if (JSON.stringify(known) !== JSON.stringify(r.cities)) known = r.cities;
      setCities(known);
    }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { reload(); }, [reload]);

  return { cities, failed, reload };
}
