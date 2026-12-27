import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Keyboard, BackHandler,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import {
  Icon, StoreCategoryIcon, storeCategoryTile, useFlyToCart, StoreSearchBar, StoreBanner, PetTypeRow, SizeRow, FilterChips,
  StoreFilterSheet, CartPill, Press, Skeleton, Loaded, Bones, Bone, CART_PILL_SPACE, NO_STORE_FILTERS, storeFilterCount, storeFilterQuery, storeFilterTitle,
  type StoreFilters, type StoreFilterOptions, type StoreSlide,
} from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { useCached } from '@wag/ui-mobile';
import { cart } from '../../src/store/cart';
import { StoreProductCard } from '../../src/components/StoreProductCard';
import { OptionDrawerProvider } from '../../src/components/OptionDrawer';

const PAGE_SIZE = 20;
const SHELF_CARD = 168;
/** The longest the whole front page waits for its slower shelves once the products are here. */
const SHELF_WAIT_MS = 2500;
/** Fills the empty half of the last row (the list drops a plain null). */
const GAP = { id: 'gap' };
const NONE: any[] = [];
const keyOf = (p: any) => p.id;

/** Searches that find something; they take turns in the empty search box. */
const HINTS = ['shampoo', 'harness', 'leash', 'dog bed', 'winter jacket'];

/** An odd last product keeps its half of the row instead of stretching across it. */
const evened = (list: any[]) => (list.length % 2 ? [...list, GAP] : list);
const withMore = (first: any[], more: any[]) => (more.length ? [...first, ...more.filter((p) => !first.some((c) => c.id === p.id))] : first);

/** Loads the pages after the first as the partner scrolls. Starts afresh when `about` changes. */
function useMorePages(about: string, shown: number, total: number, query: object) {
  const [more, setMore] = useState<{ about: string; items: any[] }>({ about, items: NONE });
  const [busy, setBusy] = useState(false);
  const now = useRef({ about, page: 2, asking: false });
  if (now.current.about !== about) now.current = { about, page: 2, asking: false };
  const items = more.about === about ? more.items : NONE;
  const load = async () => {
    const mine = now.current;
    if (mine.asking || !shown || shown + items.length >= total) return;
    mine.asking = true;
    setBusy(true);
    try {
      const res = await wagApi.store.listProducts({ ...query, page: mine.page, pageSize: PAGE_SIZE });
      // A new search or filter started while this page was on its way: drop it.
      if (mine !== now.current) return;
      mine.page += 1;
      setMore((cur) => ({ about, items: withMore(cur.about === about ? cur.items : NONE, res.data) }));
    } catch {
      // The next scroll tries again.
    } finally {
      mine.asking = false;
      if (mine === now.current) setBusy(false);
    }
  };
  return { items, busy, load };
}

/** What this partner ordered before, the last bought first. Empty when there is nothing. */
async function fetchAgain(): Promise<{ ids: string[]; data: any[] }> {
  const orders: any[] = await wagApi.store.listOrders();
  const ids: string[] = [];
  for (const o of [...orders].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))) {
    for (const it of o.items ?? []) if (it.productId && !ids.includes(it.productId)) ids.push(it.productId);
  }
  ids.splice(20);
  if (!ids.length) return { ids, data: NONE };
  const r = await wagApi.store.listProducts({ ids: ids.join(','), pageSize: 20 });
  return { ids, data: [...r.data].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).slice(0, 8) };
}

export default function PartnerStoreScreen() {
  const [filters, setFilters] = useState<StoreFilters>({});
  // "Order again" opened in full: the partner's own past products instead of the whole store.
  const [showAgain, setShowAgain] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [search, setSearch] = useState('');
  // What is actually searched for: follows `search` after a short pause, so typing doesn't fire a request per key.
  const [query, setQuery] = useState('');
  const flyer = useFlyToCart();
  const [refreshing, setRefreshing] = useState(false);

  // The front page: remembered from last time, so it opens complete. Each shelf hides when it has nothing to show.
  const front = useCached<any>('store:front', () => wagApi.store.listProducts({ page: 1, pageSize: PAGE_SIZE }), { persist: true });
  const cats = useCached<any[]>('store:categories', () => wagApi.store.listCategories(), { persist: true });
  // A server without the filters yet answers 404: the store then offers the pets only.
  const filterList = useCached<any>('store:filters', () => wagApi.store.getFilters(), { persist: true });
  const bestList = useCached<any>('store:best', () => wagApi.store.getBestsellers(8), { persist: true });
  // The front-page shelves: products ticked "Bestseller in app" on the website ("Restock your kit"), and past orders.
  const againList = useCached<{ ids: string[]; data: any[] }>('store:again', fetchAgain, { persist: true });
  const again = againList.data?.data ?? NONE;
  const againIds = againList.data?.ids ?? NONE;

  const categories = cats.data ?? NONE;
  const choices = filterList.data ?? NO_STORE_FILTERS;
  const best: any[] = bestList.data?.data ?? NONE;

  // Everything above the products is shown together, once: a shelf that arrived later would push the page around.
  const answered = (c: { data: unknown; failed: boolean }) => c.data !== undefined || c.failed;
  const complete = !!front.data && [cats, filterList, bestList, againList].every(answered);
  const [waited, setWaited] = useState(false);
  const opened = useRef(false);
  if (complete || (waited && front.data)) opened.current = true;
  const ready = opened.current;
  useEffect(() => {
    if (ready || !front.data) return;
    const t = setTimeout(() => setWaited(true), SHELF_WAIT_MS);
    return () => clearTimeout(t);
  }, [ready, front.data]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  // The filtered list lies over the front page, which keeps its place underneath.
  const filterCount = storeFilterCount(filters);
  const browsing = filterCount === 0 && !query && !showAgain;
  const wanted = useMemo(() => ({ ...storeFilterQuery(filters), ids: showAgain ? againIds.join(',') : undefined, search: query || undefined }), [filters, showAgain, againIds, query]);
  const about = JSON.stringify(wanted);
  const [found, setFound] = useState<{ about: string; items: any[]; total: number } | null>(null);
  const [findFailed, setFindFailed] = useState(false);
  const newest = useRef(0);
  const foundList = useRef<FlatList>(null);
  const find = useCallback(async () => {
    // Only the newest request may update the screen: a slow answer for "do" must not overwrite the one for "dog".
    const mine = ++newest.current;
    setFindFailed(false);
    try {
      const r = await wagApi.store.listProducts({ ...wanted, page: 1, pageSize: PAGE_SIZE });
      if (mine !== newest.current) return;
      foundList.current?.scrollToOffset({ offset: 0, animated: false });
      setFound({ about: JSON.stringify(wanted), items: r.data, total: r.total });
    } catch {
      if (mine === newest.current) setFindFailed(true);
    }
  }, [wanted]);
  useEffect(() => {
    if (browsing) { newest.current += 1; setFound(null); setFindFailed(false); return; }
    find();
  }, [browsing, find]);
  const finding = !browsing && found?.about !== about && !findFailed;

  const frontMore = useMorePages('front', front.data?.data.length ?? 0, front.data?.total ?? 0, {});
  const foundMore = useMorePages(about, found?.about === about ? found.items.length : 0, found?.total ?? 0, wanted);

  // The cart may have changed on the product page, in the cart or after an order.
  const [looking, setLooking] = useState(false);
  useFocusEffect(useCallback(() => {
    setLooking(true);
    cart.refresh().catch(() => {});
    return () => setLooking(false);
  }, []));

  const show = useCallback((next: StoreFilters) => { setShowAgain(false); setFilters(next); }, []);
  const leaveFilters = useCallback(() => { setSearch(''); setQuery(''); setShowAgain(false); setFilters({}); Keyboard.dismiss(); }, []);
  // The phone's Back button closes the filtered list first, as the arrow on it does.
  useFocusEffect(useCallback(() => {
    if (browsing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { leaveFilters(); return true; });
    return () => sub.remove();
  }, [browsing, leaveFilters]));

  const refreshAll = () => Promise.all([front, cats, filterList, bestList, againList].map((c) => c.refresh()));
  const onRefresh = async () => { setRefreshing(true); await (browsing ? refreshAll() : find()); setRefreshing(false); };

  const options = useMemo<StoreFilterOptions>(() => ({ ...choices, categories }), [choices, categories]);
  const countOf = (f: StoreFilters) => wagApi.store.listProducts({ ...storeFilterQuery(f), search: query || undefined, pageSize: 1 }).then((r) => r.total);
  const filterTitle = query ? `Results for "${query}"` : showAgain ? 'Order again' : storeFilterTitle(filters, options);

  // The plugin's "Partner discount %": at 0 partners pay the website's price, so the banner says nothing about it.
  const priced = (front.data?.data ?? NONE).find((p: any) => Number(p.tradePrice) < Number(p.retailPrice));
  const pct = priced ? Math.round((1 - Number(priced.tradePrice) / Number(priced.retailPrice)) * 100) : 0;

  const slides = useMemo<StoreSlide[]>(() => [
    ...(pct > 0 ? [{ key: 'price', title: `Partner prices,\n${pct}% off the website`, text: 'Restock what you use on jobs. Delivered to your address.', chip: 'Discount already included' }] : []),
    ...(best.length ? [{
      key: 'best', tone: 'cream' as const, title: 'Restock\nyour kit', text: 'What other partners order most.',
      chip: 'Shop now', imageUrl: best[0].imageUrls?.[0], onPress: () => show({ best: true }),
    }] : []),
    ...(choices.combos.count > 0 ? [{
      key: 'combos', tone: 'orange' as const, title: 'Sets and\ncombos', text: 'Collars and harnesses with their matching leash.',
      chip: 'See combos', imageUrl: choices.combos.imageUrl, onPress: () => show({ combo: true }),
    }] : []),
  ], [pct, best, choices, show]);

  const total: number = front.data?.total ?? 0;
  const { fly } = flyer;
  // Out of sight, the banner rests.
  const [past, setPast] = useState(false);
  const pastRef = useRef(false);
  const onScroll = useCallback((e: any) => {
    const now = e.nativeEvent.contentOffset.y > 420;
    if (now !== pastRef.current) { pastRef.current = now; setPast(now); }
  }, []);

  // The client's order: pet type, banner, size, top sellers; then the categories and everything else.
  const frontHead = useMemo(() => (
    <View>
      <PetTypeRow options={options} bestImageUrl={best.length ? best[0].imageUrls?.[0] ?? '' : null} onPick={show} />
      <StoreBanner slides={slides} paused={past || !looking || !browsing} />
      <SizeRow sizes={choices.sizes} onPick={show} />

      {best.length > 0 && (
        <ShelfRow title="Restock your kit" sub="What other partners order most" onSeeAll={() => show({ best: true })} products={best} onFly={fly} />
      )}

      {categories.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, styles.pad, { marginTop: 26 }]}>Shop by category</Text>
          <View style={styles.catGrid}>
            {categories.map((c, i) => (
              <Press key={c.id} style={styles.cat} onPress={() => show({ categoryId: c.id })} accessibilityRole="button" accessibilityLabel={`Show ${c.name}`}>
                <View style={[styles.catTile, { backgroundColor: storeCategoryTile(i) }]}><StoreCategoryIcon category={c.name} size={50} /></View>
                <Text style={styles.catName} numberOfLines={2}>{c.name}</Text>
              </Press>
            ))}
          </View>
        </>
      )}

      {again.length > 0 && (
        <ShelfRow title="Order again" sub="From your last orders" onSeeAll={() => { setFilters({}); setShowAgain(true); }} products={again} onFly={fly} />
      )}

      <View style={[styles.sectionHead, styles.pad]}>
        <View>
          <Text style={styles.sectionTitle}>All products</Text>
          {total > 0 && <Text style={styles.sectionSub}>{total} products</Text>}
        </View>
      </View>
    </View>
  ), [options, best, slides, choices, categories, again, total, show, fly, past, looking, browsing]);

  const renderProduct = useCallback(({ item }: { item: any }) => (item === GAP ? <View style={{ flex: 1 }} /> : <StoreProductCard product={item} onFly={fly} />), [fly]);
  const frontItems = useMemo(() => withMore(front.data?.data ?? NONE, frontMore.items), [front.data, frontMore.items]);
  const frontRows = useMemo(() => evened(frontItems), [frontItems]);
  const foundItems = found ? found.items : NONE;
  const foundRows = useMemo(() => evened(withMore(foundItems, foundMore.items)), [foundItems, foundMore.items]);
  const refresher = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandBrown} />;
  const listProps = {
    numColumns: 2,
    keyExtractor: keyOf,
    renderItem: renderProduct,
    contentContainerStyle: styles.listContent,
    columnWrapperStyle: styles.row,
    keyboardShouldPersistTaps: 'handled' as const,
    keyboardDismissMode: 'on-drag' as const,
    onEndReachedThreshold: 0.8,
    initialNumToRender: 4,
    maxToRenderPerBatch: 4,
    windowSize: 7,
    refreshControl: refresher,
  };
  const more = <ActivityIndicator style={{ marginVertical: spacing[4] }} color={colors.brandBrown} />;

  return (
    <OptionDrawerProvider>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>Partner store</Text>
            <Text style={styles.title}>Store</Text>
          </View>
          <TouchableOpacity style={styles.ordersBtn} onPress={() => router.push('/store/orders' as any)} accessibilityRole="button">
            <Text style={styles.ordersText}>My orders</Text>
          </TouchableOpacity>
        </View>

        <StoreSearchBar
          value={search}
          onChange={(t) => { setSearch(t); if (!t) setQuery(''); }}
          onSubmit={() => setQuery(search.trim())}
          hints={HINTS}
          filterCount={filterCount}
          onFilter={() => setSheet(true)}
        />

        <View style={{ flex: 1 }}>
          <View style={[StyleSheet.absoluteFill, !browsing && styles.hidden]} pointerEvents={browsing ? 'auto' : 'none'} importantForAccessibility={browsing ? 'auto' : 'no-hide-descendants'}>
            {front.failed && !front.data ? (
              <View style={styles.empty}>
                <TouchableOpacity onPress={refreshAll} accessibilityRole="button">
                  <Text style={styles.emptyText}>Couldn't load products. Tap to try again.</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Loaded ready={ready} placeholder={<FrontBones />} fill>
                <FlatList
                  {...listProps}
                  data={frontRows}
                  onScroll={onScroll}
                  scrollEventThrottle={32}
                  onEndReached={frontMore.load}
                  ListHeaderComponent={frontHead}
                  ListFooterComponent={(
                    <View>
                      {frontMore.busy && more}
                      {frontItems.length > 0 && frontItems.length >= total && <BrandCard />}
                    </View>
                  )}
                />
              </Loaded>
            )}
          </View>

          {!browsing && (
            <View style={styles.over}>
              <View style={[styles.filterHead, styles.pad]}>
                <TouchableOpacity style={styles.filterBack} onPress={leaveFilters} accessibilityRole="button" accessibilityLabel="Back to the whole store">
                  <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={16} color={colors.textPrimary} /></View>
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle} numberOfLines={1}>{filterTitle}</Text>
                  {/* Keeps its line while the new count is on its way, so nothing under it moves. */}
                  <Text style={styles.sectionSub}>{finding || !found ? ' ' : `${found.total} ${found.total === 1 ? 'product' : 'products'}`}</Text>
                </View>
              </View>
              {/* In a box of its own: a sideways row left loose here would stretch down the page. */}
              {!showAgain && <View><FilterChips filters={filters} options={options} onChange={show} onOpen={() => setSheet(true)} /></View>}
              <Loaded ready={!!found || findFailed} placeholder={<View style={styles.loading}><Skeleton kind="grid" what="products" /></View>} fill>
                {/* The last results stay, dimmed, while the next ones are fetched. */}
                <FlatList
                  {...listProps}
                  ref={foundList}
                  style={finding && styles.dim}
                  data={findFailed ? NONE : foundRows}
                  onEndReached={foundMore.load}
                  ListFooterComponent={foundMore.busy ? more : null}
                  ListEmptyComponent={(
                    <View style={styles.empty}>
                      {findFailed ? (
                        <TouchableOpacity onPress={find} accessibilityRole="button">
                          <Text style={styles.emptyText}>Couldn't load products. Tap to try again.</Text>
                        </TouchableOpacity>
                      ) : (
                        <>
                          <Icon name="bag" size={40} color={colors.textDisabled} />
                          <Text style={styles.emptyText}>{query ? `No products match "${query}"` : 'No products match these filters'}</Text>
                          {filterCount > 0 && <TouchableOpacity style={styles.emptyBtn} onPress={() => show({})} accessibilityRole="button"><Text style={styles.emptyBtnText}>Clear filters</Text></TouchableOpacity>}
                        </>
                      )}
                    </View>
                  )}
                />
              </Loaded>
            </View>
          )}
        </View>
        <CartPill cart={cart} onPress={() => router.push('/store/cart' as any)} targetRef={flyer.targetRef} bounce={flyer.bounce} />
        <StoreFilterSheet visible={sheet} filters={filters} options={options} countOf={countOf} onApply={(f) => { setSheet(false); show(f); }} onClose={() => setSheet(false)} />
        {flyer.overlay}
      </SafeAreaView>
    </OptionDrawerProvider>
  );
}

/** A titled row of product cards that scrolls sideways. */
function ShelfRow({ title, sub, onSeeAll, products, onFly }: { title: string; sub: string; onSeeAll: () => void; products: any[]; onFly: React.ComponentProps<typeof StoreProductCard>['onFly'] }) {
  return (
    <View>
      <View style={[styles.sectionHead, styles.pad]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.sectionSub}>{sub}</Text>
        </View>
        <TouchableOpacity onPress={onSeeAll} hitSlop={10} accessibilityRole="button" accessibilityLabel={`See all: ${title}`}>
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelf}
        data={products}
        keyExtractor={keyOf}
        renderItem={({ item }) => <StoreProductCard product={item} onFly={onFly} width={SHELF_CARD} />}
        initialNumToRender={3}
        maxToRenderPerBatch={2}
        windowSize={3}
      />
    </View>
  );
}

/** Grey shapes in the places the store's front page will fill. */
function FrontBones() {
  return (
    <Bones what="the store">
      <View style={styles.boneCircles}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={styles.boneCircle}><Bone w={68} h={68} r={34} /><Bone w={48} h={11} style={{ marginTop: 9 }} /></View>)}
      </View>
      <View style={[styles.pad, { marginTop: spacing[4] }]}><Bone w="100%" h={186} r={24} /></View>
      <View style={[styles.pad, { marginTop: 48 }]}><Bone w={130} h={18} /></View>
      <View style={styles.boneShelf}>{[0, 1, 2, 3].map((i) => <Bone key={i} w={104} h={122} r={20} />)}</View>
      <View style={[styles.pad, { marginTop: 30 }]}><Bone w={130} h={18} /></View>
      <View style={styles.boneShelf}>{[0, 1, 2].map((i) => <Bone key={i} w={SHELF_CARD} h={270} r={20} />)}</View>
    </Bones>
  );
}

/** The client's own words, at the end of the store. */
function BrandCard() {
  return (
    <View style={styles.brand}>
      <View style={styles.brandIcon}><Icon name="shield" size={22} color={colors.success} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.brandTitle}>Why our own brand</Text>
        <Text style={styles.brandText}>Every product is what our groomers already carry on jobs. If it isn’t good enough for them, we don’t sell it.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  pad: { paddingHorizontal: spacing[5] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[3] },
  eyebrow: { fontFamily: 'Inter', fontSize: 11, fontWeight: '800', letterSpacing: 1.3, textTransform: 'uppercase', color: colors.marigoldDark },
  title: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.textPrimary, marginTop: 1 },
  ordersBtn: { height: 36, justifyContent: 'center', paddingHorizontal: spacing[3], borderRadius: radii.full, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.white },
  ordersText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '700', color: colors.brandBrown },
  hidden: { opacity: 0 },
  over: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.canvas },
  dim: { opacity: 0.45 },
  boneCircles: { flexDirection: 'row', paddingHorizontal: spacing[5] - 4, paddingTop: spacing[2] },
  boneCircle: { flex: 1, alignItems: 'center' },
  boneShelf: { flexDirection: 'row', gap: 12, paddingHorizontal: spacing[5], marginTop: 14, overflow: 'hidden' },
  listContent: { paddingBottom: CART_PILL_SPACE },
  row: { gap: spacing[3], paddingHorizontal: spacing[5], marginBottom: spacing[3] },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 26, marginBottom: 12 },
  sectionTitle: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  sectionSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  seeAll: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.marigoldDark },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing[5] - 5, marginTop: 12 },
  cat: { width: '25%', paddingHorizontal: 5, marginBottom: 14, alignItems: 'center' },
  catTile: { width: '100%', height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  catName: { fontFamily: 'Inter', fontSize: 11.5, fontWeight: '700', color: colors.textPrimary, textAlign: 'center', marginTop: 7, lineHeight: 14 },
  shelf: { gap: 12, paddingHorizontal: spacing[5] },
  filterHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[3], marginBottom: spacing[3] },
  filterBack: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  brand: { flexDirection: 'row', gap: 14, alignItems: 'flex-start', marginHorizontal: spacing[5], marginTop: spacing[4], backgroundColor: '#F3EAE2', borderRadius: 22, padding: 16 },
  brandIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: colors.successLight, alignItems: 'center', justifyContent: 'center' },
  brandTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  brandText: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textSecondary, lineHeight: 19, marginTop: 3 },
  empty: { alignItems: 'center', paddingTop: spacing[12] },
  loading: { paddingTop: spacing[2], paddingHorizontal: spacing[5] },
  emptyText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, marginTop: spacing[3] },
  emptyBtn: { marginTop: spacing[4], height: 42, justifyContent: 'center', paddingHorizontal: spacing[5], borderRadius: radii.full, backgroundColor: colors.brandBrown },
  emptyBtnText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.white },
});
