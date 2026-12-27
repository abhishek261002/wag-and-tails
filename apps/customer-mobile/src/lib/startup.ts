import type { Product } from '@wag/shared-types';
import { preloadPhotos } from '@wag/ui-mobile';
import { wagApi } from './api';
import { peekCached, warmCached } from './cached';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The two answers Home cannot be drawn without. The rest of Home and the Store are fetched beside them. */
export async function warmHome(atMostMs: number) {
  const first = Promise.all([
    warmCached('pets', () => wagApi.pets.list(), true),
    warmCached('me', () => wagApi.client.get('/users/me'), true),
  ]);
  const beside = Promise.all([
    warmCached('notifications', () => wagApi.client.get('/notifications?limit=30')),
    warmCached('notifications:unread', () => wagApi.client.get('/notifications/unread-count')),
    warmCached('bookings:upcoming:20', () => wagApi.bookings.list({ scope: 'upcoming', pageSize: 20 })),
    warmCached('store:front', () => wagApi.store.listProducts({ page: 1, pageSize: 20 }), true),
  ]);
  // Not needed to open the app, but it makes the first visit to the Store complete.
  void Promise.all([
    warmCached('store:best', () => wagApi.store.getBestsellers(8), true),
    warmCached('store:categories', () => wagApi.store.listCategories(), true),
    warmCached('store:filters', () => wagApi.store.getFilters(), true),
    // The Offers number on the Account tab.
    warmCached('offers', () => wagApi.client.get('/coupons/active')),
    // The Bookings tab as it opens (the key and shape of app/(tabs)/bookings.tsx).
    warmCached('bookings:upcoming|all|0', () => wagApi.bookings.list({ scope: 'upcoming', page: 1, pageSize: 15 }).then((r) => ({ key: 'bookings:upcoming|all|0', items: r.data, total: r.total }))),
  ]).then(() => preloadPhotos((peekCached<{ data: Product[] }>('store:best')?.data ?? []).slice(0, 3).map((p) => p.imageUrls?.[0])));
  // With last time's answers on the phone, Home is already complete.
  const known = !!peekCached('pets') && !!peekCached('me');
  await Promise.race([known ? wait(250) : first.then(() => Promise.race([beside, wait(500)])), wait(atMostMs)]);
}
