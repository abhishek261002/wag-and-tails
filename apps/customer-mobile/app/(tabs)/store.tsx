import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView,
  RefreshControl, ActivityIndicator, Keyboard,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import {
  Icon, StoreCategoryIcon, storeCategoryTile, useFlyToCart, StoreSearchBar, StoreBanner, PetTypeRow, SizeRow, FilterChips,
  StoreFilterSheet, CartPill, Press, Skeleton, CART_PILL_SPACE, NO_STORE_FILTERS, storeFilterCount, storeFilterQuery, storeFilterTitle,
  type StoreFilters, type StoreFilterOptions, type StoreSlide,
} from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { cart } from '../../src/store/cart';
import { StoreProductCard } from '../../src/components/StoreProductCard';

const PAGE_SIZE = 20;
const SHELF_CARD = 168;
/** Fills the empty half of the last row (the list drops a plain null). */
const GAP = { id: 'gap' };

/** Searches that find something; they take turns in the empty search box. */
const HINTS = ['shampoo', 'harness', 'dog bed', 'winter jacket', 'leash', 'treats'];

export default function StoreScreen() {
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [filters, setFilters] = useState<StoreFilters>({});
  const [sheet, setSheet] = useState(false);
  const [choices, setChoices] = useState(NO_STORE_FILTERS);
  const [search, setSearch] = useState('');
  // What is actually searched for: follows `search` after a short pause, so typing doesn't fire a request per key.
  const [query, setQuery] = useState('');
  const flyer = useFlyToCart();
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // The front-page shelves: products ticked "Bestseller in app" on the website, and dog or cat products for the first pet.
  const [best, setBest] = useState<any[]>([]);
  const [pet, setPet] = useState<{ name: string; species: 'dog' | 'cat'; breed?: string } | null>(null);
  const [forPet, setForPet] = useState<any[]>([]);
  // Only the newest request may update the screen: a slow answer for "do" must not overwrite the one for "dog".
  const requestId = useRef(0);
  // The server sends one page at a time; the rest load as the customer scrolls.
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextPage = useRef(2);
  const fetchingMore = useRef(false);
  const list = useRef<FlatList>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const wanted = useCallback(() => ({ ...storeFilterQuery(filters), search: query || undefined }), [filters, query]);

  const load = useCallback(async () => {
    const mine = ++requestId.current;
    setLoading(true);
    try {
      const [cats, prods] = await Promise.all([
        wagApi.store.listCategories(),
        wagApi.store.listProducts({ ...wanted(), page: 1, pageSize: PAGE_SIZE }),
      ]);
      if (mine !== requestId.current) return;
      setCategories(cats);
      setProducts(prods.data);
      setTotal(prods.total);
      nextPage.current = 2;
      setFailed(false);
    } catch {
      if (mine === requestId.current) setFailed(true);
    } finally {
      if (mine === requestId.current) setLoading(false);
    }
  }, [wanted]);

  useEffect(() => { load(); }, [load]);

  // The shelves on the store's front page. Each one hides when it has nothing to show.
  const loadShelves = useCallback(async () => {
    // A server without the filters yet answers 404: the store then offers the pets only.
    wagApi.store.getFilters().then(setChoices).catch(() => {});
    wagApi.store.getBestsellers(8).then((r) => setBest(r.data)).catch(() => {});
    try {
      const pets: any[] = await wagApi.pets.list();
      const first = pets.find((p) => p.species === 'dog' || p.species === 'cat');
      if (!first) { setPet(null); setForPet([]); return; }
      setPet({ name: first.name, species: first.species, breed: first.breed });
      const r = await wagApi.store.listProducts({ tag: first.species, pageSize: 8 });
      setForPet(r.data);
    } catch { /* the shelf stays hidden */ }
  }, []);
  useEffect(() => { loadShelves(); }, [loadShelves]);

  // The cart may have changed on the product page, in the cart or after an order.
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));

  const loadMore = async () => {
    if (fetchingMore.current || loading || products.length >= total) return;
    fetchingMore.current = true;
    setLoadingMore(true);
    const mine = requestId.current;
    try {
      const res = await wagApi.store.listProducts({ ...wanted(), page: nextPage.current, pageSize: PAGE_SIZE });
      // A new search or category started while this page was on its way: drop it.
      if (mine !== requestId.current) return;
      nextPage.current += 1;
      setTotal(res.total);
      setProducts((cur) => [...cur, ...res.data.filter((p) => !cur.some((c) => c.id === p.id))]);
    } catch {
      // The next scroll tries again.
    } finally {
      fetchingMore.current = false;
      setLoadingMore(false);
    }
  };

  const onRefresh = async () => { setRefreshing(true); await Promise.all([load(), loadShelves()]); setRefreshing(false); };
  const show = (next: StoreFilters) => { setFilters(next); list.current?.scrollToOffset({ offset: 0, animated: false }); };
  const options: StoreFilterOptions = { ...choices, categories };
  const countOf = (f: StoreFilters) => wagApi.store.listProducts({ ...storeFilterQuery(f), search: query || undefined, pageSize: 1 }).then((r) => r.total);
  const filterCount = storeFilterCount(filters);
  const browsing = filterCount === 0 && !query;
  const filterTitle = query ? `Results for "${query}"` : storeFilterTitle(filters, options);

  // Not the ones already shown under Bestsellers just above.
  const petShelf = forPet.filter((p) => !best.some((b) => b.id === p.id));

  // The first slide is the client's own words; the others open part of the store and hide when that part is empty.
  const slides: StoreSlide[] = [
    { key: 'brand', title: 'Made in India,\nmade for Indian coats', text: 'Formulated for monsoon damp, hard water and tick season.', chip: 'Free delivery over ₹999' },
    ...(best.length ? [{
      key: 'best', tone: 'cream' as const, title: 'Our\nbestsellers', text: 'What other pet parents keep buying.',
      chip: 'Shop bestsellers', imageUrl: best[0].imageUrls?.[0], onPress: () => show({ best: true }),
    }] : []),
    ...(choices.combos.count > 0 ? [{
      key: 'combos', tone: 'orange' as const, title: 'Sets and\ncombos', text: 'Collars and harnesses with their matching leash.',
      chip: 'See combos', imageUrl: choices.combos.imageUrl, onPress: () => show({ combo: true }),
    }] : []),
  ];

  // The client's order: pet type, banner, size, top sellers; then the categories and everything else.
  const front = (
    <View>
      <PetTypeRow options={options} bestImageUrl={best.length ? best[0].imageUrls?.[0] ?? '' : null} onPick={show} />
      <StoreBanner slides={slides} />
      <SizeRow sizes={choices.sizes} onPick={show} />

      {best.length > 0 && (
        <ShelfRow title="Bestsellers" sub="What other pet parents keep buying" onSeeAll={() => show({ best: true })}>
          {best.map((p) => <StoreProductCard key={p.id} product={p} onFly={flyer.fly} width={SHELF_CARD} />)}
        </ShelfRow>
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

      {pet && petShelf.length > 0 && (
        <ShelfRow title={`For ${pet.name}`} sub={`${pet.species === 'dog' ? 'Dog' : 'Cat'} products${pet.breed ? `, for a ${pet.breed.toLowerCase()}` : ''}`} onSeeAll={() => show({ pet: pet.species })}>
          {petShelf.map((p) => <StoreProductCard key={p.id} product={p} onFly={flyer.fly} width={SHELF_CARD} />)}
        </ShelfRow>
      )}

      <View style={[styles.sectionHead, styles.pad]}>
        <View>
          <Text style={styles.sectionTitle}>All products</Text>
          {total > 0 && <Text style={styles.sectionSub}>{total} products</Text>}
        </View>
      </View>
    </View>
  );

  const filtered = (
    <View>
      <View style={[styles.filterHead, styles.pad]}>
        <TouchableOpacity style={styles.filterBack} onPress={() => { setSearch(''); setQuery(''); show({}); Keyboard.dismiss(); }} accessibilityRole="button" accessibilityLabel="Back to the whole store">
          <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={16} color={colors.textPrimary} /></View>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle} numberOfLines={1}>{filterTitle}</Text>
          {!loading && <Text style={styles.sectionSub}>{total} {total === 1 ? 'product' : 'products'}</Text>}
        </View>
      </View>
      <FilterChips filters={filters} options={options} onChange={show} onOpen={() => setSheet(true)} />
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>The Indian Pet Company</Text>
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

      <FlatList
        ref={list}
        // An odd last product keeps its half of the row instead of stretching across it.
        data={products.length % 2 ? [...products, GAP] : products}
        numColumns={2}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ flex: 1 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={browsing ? front : filtered}
        ListFooterComponent={
          <View>
            {loadingMore && <ActivityIndicator style={{ marginVertical: spacing[4] }} color={colors.brandBrown} />}
            {browsing && products.length > 0 && products.length >= total && <BrandCard />}
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandBrown} />}
        columnWrapperStyle={styles.row}
        renderItem={({ item: product }) => (product === GAP ? <View style={{ flex: 1 }} /> : <StoreProductCard product={product} onFly={flyer.fly} />)}
        ListEmptyComponent={
          <View style={[styles.empty, loading && styles.loading]}>
            {loading ? (
              <Skeleton kind="grid" what="products" />
            ) : failed ? (
              <TouchableOpacity onPress={load} accessibilityRole="button">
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
        }
      />
      <CartPill cart={cart} onPress={() => router.push('/store/cart' as any)} targetRef={flyer.targetRef} bounce={flyer.bounce} />
      <StoreFilterSheet visible={sheet} filters={filters} options={options} countOf={countOf} onApply={(f) => { setSheet(false); show(f); }} onClose={() => setSheet(false)} />
      {flyer.overlay}
    </SafeAreaView>
  );
}

/** A titled row of product cards that scrolls sideways. */
function ShelfRow({ title, sub, onSeeAll, children }: { title: string; sub: string; onSeeAll: () => void; children: React.ReactNode }) {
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>{children}</ScrollView>
    </View>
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
