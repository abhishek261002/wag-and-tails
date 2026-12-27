import { peekCached, preloadPhotos, warmCached } from '@wag/ui-mobile';
import { router } from 'expo-router';
import { wagApi } from './api';
import { rememberApproval, wasApproved } from './approval';
import { fetchAadhaarDone, fetchProfile, warmProfile, type MyProfile } from './profile';
import { useAuthStore } from '../store/auth.store';
import { useModeStore } from '../store/mode.store';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Fetches what the Jobs page is made of, and the other tabs beside it, waiting `atMostMs` at the longest. */
export async function warmJobs(atMostMs: number) {
  const first = Promise.all([
    warmProfile(),
    warmCached('jobs:open', () => wagApi.partner.getOpenJobs()),
    warmCached('jobs:mine', () => wagApi.partner.getMyJobs()),
    warmCached('aadhaar', fetchAadhaarDone, true),
    warmCached('dues', () => wagApi.partner.getDues(), true),
  ]);
  void first.then(() => Promise.all([
    warmCached('earnings', () => wagApi.partner.getEarnings()),
    warmCached('store:front', () => wagApi.store.listProducts({ page: 1, pageSize: 20 }), true),
    warmCached('store:categories', () => wagApi.store.listCategories(), true),
    warmCached('store:filters', () => wagApi.store.getFilters(), true),
    warmCached('store:best', () => wagApi.store.getBestsellers(8), true),
  ])).then(() => preloadPhotos((peekCached<{ data: any[] }>('store:best')?.data ?? []).slice(0, 3).map((p) => p.imageUrls?.[0])));
  await Promise.race([first, wait(atMostMs)]);
  // Someone who only walks starts on Walking, unless they chose a side before.
  const modes = peekCached<MyProfile>('profile')?.modes ?? [];
  if (!useModeStore.getState().chosen && modes.includes('walking') && !modes.includes('grooming')) useModeStore.setState({ mode: 'walking' });
}

/** Where the app opens, decided while the opening screen is up. */
let opensAt: '/(tabs)/jobs' | '/(auth)/pending-approval' = '/(tabs)/jobs';
export const openingPage = () => opensAt;

/**
 * A partner whose application is still pending lands on the "under review" page, not on the jobs. Someone approved last
 * time goes straight in (also from a notification) and is checked behind the scenes; anyone else waits for the answer.
 */
export async function decideOpeningPage() {
  const { isAuthenticated, userId } = useAuthStore.getState();
  if (!isAuthenticated) return;
  const ask = async () => {
    const approved = (await fetchProfile()).status === 'approved';
    await rememberApproval(userId, approved);
    return approved;
  };
  if (await wasApproved(userId)) {
    ask().then((ok) => { if (!ok && useAuthStore.getState().isAuthenticated) router.replace('/(auth)/pending-approval'); }).catch(() => {});
    return;
  }
  // No answer: open the jobs rather than leaving someone who is signed in stranded.
  if ((await ask().catch(() => true)) === false) opensAt = '/(auth)/pending-approval';
}
