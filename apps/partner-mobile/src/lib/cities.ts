import { useCallback, useEffect, useState } from 'react';
import { wagApi } from './api';

/** The cities we operate in, as the website lists them. `cities` is null until they have loaded. */
export function useServiceCities() {
  const [cities, setCities] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => {
    setFailed(false);
    wagApi.maps.publicServiceCities().then((r) => setCities(r.cities)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { reload(); }, [reload]);

  return { cities, failed, reload };
}
