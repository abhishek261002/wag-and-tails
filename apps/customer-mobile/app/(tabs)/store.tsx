import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView,
  TextInput, RefreshControl, ActivityIndicator, Keyboard, Animated,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Icon, StoreCategoryIcon, storeCategoryTile, useFlyToCart } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { cart } from '../../src/store/cart';
import { CartCountBadge } from '../../src/components/CartCountBadge';
import { AddedBar } from '../../src/components/AddedBar';
import { StoreProductCard } from '../../src/components/StoreProductCard';
import { useAddedNotice } from '../../src/store/addedNotice';

const PAGE_SIZE = 20;
const SHELF_CARD = 168;

/** What the product grid shows: everything, one category, the Bestsellers, or the products for the customer's pet. */
type Shelf = { kind: 'all' } | { kind: 'category'; id: string; name: string } | { kind: 'best' } | { kind: 'pet' };

export default function StoreScreen() {
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [shelf, setShelf] = useState<Shelf>({ kind: 'all' });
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

  const filters = useCallback(() => ({
    categoryId: shelf.kind === 'category' ? shelf.id : undefined,
    tag: shelf.kind === 'pet' ? pet?.species : undefined,
    search: query || undefined,
  }), [shelf, query, pet?.species]);

  const load = useCallback(async () => {
    const mine = ++requestId.current;
    setLoading(true);
    try {
      const [cats, prods] = await Promise.all([
        wagApi.store.listCategories(),
        shelf.kind === 'best' && !query
          ? wagApi.store.getBestsellers(24).then((r) => ({ data: r.data, total: r.data.length }))
          : wagApi.store.listProducts({ ...filters(), page: 1, pageSize: PAGE_SIZE }),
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
  }, [shelf, query, filters]);

  useEffect(() => { load(); }, [load]);

  // The shelves on the store's front page. Each one hides when it has nothing to show.
  const loadShelves = useCallback(async () => {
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
  // "Added to cart" is about what was just done here: nothing old is shown on coming back, nothing is left on leaving.
  useFocusEffect(useCallback(() => {
    useAddedNotice.getState().hide();
    return () => useAddedNotice.getState().hide();
  }, []));

  const loadMore = async () => {
    if (shelf.kind === 'best' && !query) return;
    if (fetchingMore.current || loading || products.length >= total) return;
    fetchingMore.current = true;
    setLoadingMore(true);
    const mine = requestId.current;
    try {
      const res = await wagApi.store.listProducts({ ...filters(), page: nextPage.current, pageSize: PAGE_SIZE });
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
  const show = (next: Shelf) => { setShelf(next); list.current?.scrollToOffset({ offset: 0, animated: false }); };
  const browsing = shelf.kind === 'all' && !query;
  const filterTitle = query ? `Results for "${query}"` : shelf.kind === 'category' ? shelf.name : shelf.kind === 'best' ? 'Bestsellers' : shelf.kind === 'pet' ? `For ${pet?.name ?? 'your pet'}` : 'All products';

  // Not the ones already shown under Bestsellers just above.
  const petShelf = forPet.filter((p) => !best.some((b) => b.id === p.id));

  const front = (
    <View>
      {/* The client's words, on a plain brown card so they read easily. */}
      <View style={styles.banner}>
        <Text style={styles.bannerTitle}>Made in India,{'\n'}made for Indian coats</Text>
        <Text style={styles.bannerText}>Formulated for monsoon damp, hard water and tick season.</Text>
        <View style={styles.bannerChip}><Text style={styles.bannerChipText}>Free delivery over ₹999</Text></View>
      </View>

      {categories.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, styles.pad, { marginTop: 26 }]}>Shop by category</Text>
          <View style={styles.catGrid}>
            {categories.map((c, i) => (
              <TouchableOpacity key={c.id} style={styles.cat} onPress={() => show({ kind: 'category', id: c.id, name: c.name })} accessibilityRole="button" accessibilityLabel={`Show ${c.name}`}>
                <View style={[styles.catTile, { backgroundColor: storeCategoryTile(i) }]}><StoreCategoryIcon category={c.name} size={50} /></View>
                <Text style={styles.catName} numberOfLines={2}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      {best.length > 0 && (
        <ShelfRow title="Bestsellers" sub="What other pet parents keep buying" onSeeAll={() => show({ kind: 'best' })}>
          {best.map((p) => <StoreProductCard key={p.id} product={p} onFly={flyer.fly} width={SHELF_CARD} />)}
        </ShelfRow>
      )}

      {pet && petShelf.length > 0 && (
        <ShelfRow title={`For ${pet.name}`} sub={`${pet.species === 'dog' ? 'Dog' : 'Cat'} products${pet.breed ? `, for a ${pet.breed.toLowerCase()}` : ''}`} onSeeAll={() => show({ kind: 'pet' })}>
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
    <View style={[styles.filterHead, styles.pad]}>
      <TouchableOpacity style={styles.filterBack} onPress={() => { setSearch(''); setQuery(''); show({ kind: 'all' }); Keyboard.dismiss(); }} accessibilityRole="button" accessibilityLabel="Back to the whole store">
        <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={16} color={colors.textPrimary} /></View>
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle} numberOfLines={1}>{filterTitle}</Text>
        {!loading && <Text style={styles.sectionSub}>{total} {total === 1 ? 'product' : 'products'}</Text>}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      {/* My orders stays where it always was, next to the cart. */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>The Indian Pet Company</Text>
          <Text style={styles.title}>Store</Text>
        </View>
        <TouchableOpacity style={styles.ordersBtn} onPress={() => router.push('/store/orders' as any)} accessibilityRole="button">
          <Text style={styles.ordersText}>My orders</Text>
        </TouchableOpacity>
        <View ref={flyer.targetRef} collapsable={false}>
          <Animated.View style={{ transform: [{ scale: flyer.bounce }] }}>
            <TouchableOpacity style={styles.cartBtn} onPress={() => router.push('/store/cart' as any)} accessibilityLabel="Open cart">
              <Icon name="bag" size={21} color={colors.textPrimary} />
              <CartCountBadge style={styles.cartBadge} textStyle={styles.cartBadgeText} />
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>

      <View style={styles.searchBar}>
        <Icon name="search" size={18} color={colors.textPrimary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search shampoo, kibble, harness…"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={() => { setQuery(search.trim()); Keyboard.dismiss(); }}
          autoCorrect={false}
          accessibilityLabel="Search products"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => { setSearch(''); setQuery(''); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Clear search">
            <Icon name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        ref={list}
        data={products}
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
        renderItem={({ item: product }) => <StoreProductCard product={product} onFly={flyer.fly} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            {loading ? (
              <ActivityIndicator color={colors.brandBrown} />
            ) : failed ? (
              <TouchableOpacity onPress={load} accessibilityRole="button">
                <Text style={styles.emptyText}>Couldn't load products. Tap to try again.</Text>
              </TouchableOpacity>
            ) : (
              <>
                <Icon name="bag" size={40} color={colors.textDisabled} />
                <Text style={styles.emptyText}>{query ? `No products match "${query}"` : 'No products found'}</Text>
              </>
            )}
          </View>
        }
      />
      <AddedBar />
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
  cartBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.biscuitLighter, alignItems: 'center', justifyContent: 'center' },
  cartBadge: { position: 'absolute', top: -2, right: -2, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  cartBadgeText: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '800', color: colors.white },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginHorizontal: spacing[5], marginBottom: spacing[2], backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.borderLight, paddingHorizontal: spacing[4], height: 50 },
  searchInput: { flex: 1, fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textPrimary },
  listContent: { paddingBottom: spacing[20] },
  row: { gap: spacing[3], paddingHorizontal: spacing[5], marginBottom: spacing[3] },
  banner: { marginHorizontal: spacing[5], marginTop: spacing[3], borderRadius: 24, padding: 22, backgroundColor: colors.brandBrown },
  bannerTitle: { fontFamily: 'Inter', fontSize: 23, fontWeight: '800', color: colors.white, lineHeight: 28 },
  bannerText: { fontFamily: 'Inter', fontSize: 14, color: '#EBDCCD', lineHeight: 20, marginTop: spacing[2] },
  bannerChip: { alignSelf: 'flex-start', marginTop: 14, backgroundColor: colors.marigold, borderRadius: radii.full, paddingHorizontal: 15, paddingVertical: 8 },
  bannerChipText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.white },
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
  emptyText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, marginTop: spacing[3] },
});
