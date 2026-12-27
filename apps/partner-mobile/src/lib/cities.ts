import { useCached } from '@wag/ui-mobile';
import { wagApi } from './api';

/** The cities we operate in, as the website lists them. `cities` is null until they have loaded. */
export function useServiceCities() {
  const { data, failed, refresh } = useCached<string[]>('cities', () => wagApi.maps.publicServiceCities().then((r) => r.cities), { persist: true });
  return { cities: data ?? null, failed: failed && !data, reload: refresh };
}
