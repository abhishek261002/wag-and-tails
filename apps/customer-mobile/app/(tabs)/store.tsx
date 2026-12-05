import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, RefreshControl, Image, ActivityIndicator, Keyboard, Animated,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Icon, useFlyToCart, useProductLines, describeOptions, inr } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { cart } from '../../src/store/cart';
import { CartButton, type CartButtonControls } from '../../src/components/CartButton';
import { CartCountBadge } from '../../src/components/CartCountBadge';
import { AddedBar } from '../../src/components/AddedBar';
import { useAddedNotice } from '../../src/store/addedNotice';

const PAGE_SIZE = 20;

export default function StoreScreen() {
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // What is actually searched for: follows `search` after a short pause, so typing doesn't fire a request per key.
  const [query, setQuery] = useState('');
  const flyer = useFlyToCart();
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // Only the newest request may update the screen: a slow answer for "do" must not overwrite the one for "dog".
  const requestId = useRef(0);
  // The server sends one page at a time; the rest load as the customer scrolls.
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextPage = useRef(2);
  const fetchingMore = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    const mine = ++requestId.current;
    setLoading(true);
    try {
      const [cats, prods] = await Promise.all([
        wagApi.store.listCategories(),
        wagApi.store.listProducts({ categoryId: selectedCategory ?? undefined, search: query || undefined, page: 1, pageSize: PAGE_SIZE }),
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
  }, [selectedCategory, query]);

  useEffect(() => { load(); }, [load]);

  // The cart may have changed on the product page, in the cart or after an order.
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));
  // "Added to cart" is about what was just done here: nothing old is shown on coming back, nothing is left on leaving.
  useFocusEffect(useCallback(() => {
    useAddedNotice.getState().hide();
    return () => useAddedNotice.getState().hide();
  }, []));

  const loadMore = async () => {
    if (fetchingMore.current || loading || products.length >= total) return;
    fetchingMore.current = true;
    setLoadingMore(true);
    const mine = requestId.current;
    try {
      const res = await wagApi.store.listProducts({ categoryId: selectedCategory ?? undefined, search: query || undefined, page: nextPage.current, pageSize: PAGE_SIZE });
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

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Pet Store</Text>
        <TouchableOpacity style={styles.ordersBtn} onPress={() => router.push('/store/orders' as any)} accessibilityRole="button">
          <Text style={styles.ordersText}>My orders</Text>
        </TouchableOpacity>
        <View ref={flyer.targetRef} collapsable={false}>
          <Animated.View style={{ transform: [{ scale: flyer.bounce }] }}>
            <TouchableOpacity
              style={styles.cartBtn}
              onPress={() => router.push('/store/cart' as any)}
              accessibilityLabel="Open cart"
            >
              <Icon name="bag" size={20} color={colors.textPrimary} />
              <CartCountBadge style={styles.cartBadge} textStyle={styles.cartBadgeText} />
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <Icon name="search" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search products..."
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

      {/* Categories */}
      <FlatList
        data={[{ id: null, name: 'All', slug: 'all' }, ...categories]}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(c) => c.id ?? 'all'}
        // A horizontal list inside a column grows and shrinks with the space left by its siblings, which cropped
        // the pills (big product grid) or stretched them (few results, keyboard open). Pin it to its own height.
        style={styles.catListWrap}
        contentContainerStyle={styles.catList}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: cat }) => (
          <TouchableOpacity
            style={[styles.catChip, selectedCategory === cat.id && styles.catChipActive]}
            onPress={() => setSelectedCategory(cat.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: selectedCategory === cat.id }}
          >
            <Text style={[styles.catText, selectedCategory === cat.id && styles.catTextActive]}>
              {cat.name}
            </Text>
          </TouchableOpacity>
        )}
      />

      {/* Products */}
      <FlatList
        data={products}
        numColumns={2}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.productGrid}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={styles.productList}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: spacing[4] }} color={colors.brandBrown} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandBrown} />}
        columnWrapperStyle={{ gap: spacing[3] }}
        renderItem={({ item: product }) => <ProductCard product={product} onFly={flyer.fly} />}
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

function ProductCard({ product, onFly }: { product: any; onFly: React.ComponentProps<typeof CartButton>['onFly'] }) {
  const button = useRef<CartButtonControls>(null);
  return (
    <TouchableOpacity
      style={styles.productCard}
      onPress={() => router.push({ pathname: '/store/[id]', params: { id: product.id } } as any)}
      activeOpacity={0.9}
      accessibilityLabel={product.name}
    >
      <View style={styles.productImage}>
        {product.imageUrls?.[0] ? (
          <Image source={{ uri: product.imageUrls[0] }} style={styles.productImg} />
        ) : (
          <Icon name="bag" size={32} color={colors.textDisabled} />
        )}
      </View>
      <View style={styles.productInfo}>
        <Text style={styles.productName} numberOfLines={2}>{product.name}</Text>
        <CardPrice product={product} onShowOptions={() => button.current?.openDrawer()} />
        {product.allergyWarnings?.length > 0 && (
          <Text style={styles.allergyWarn} numberOfLines={1}>
            ⚠️ {product.allergyWarnings.join(', ')}
          </Text>
        )}
      </View>
      <CartButton product={product} onFly={onFly} controls={button} />
    </TouchableOpacity>
  );
}

/**
 * The price on a card; with several sizes or colours it is the cheapest, and says how many there are. Once one is in
 * the cart, that count is a link to the drawer, where the customer can see which.
 */
function CardPrice({ product, onShowOptions }: { product: any; onShowOptions: () => void }) {
  const { price, mrp, from, several, noun, options } = describeOptions(product);
  const inCart = useProductLines(cart, product.id).length > 0;
  return (
    <>
      <View style={styles.priceRow}>
        {from && <Text style={styles.fromText}>From</Text>}
        <Text style={styles.productPrice}>{inr(price)}</Text>
        {mrp > price && <Text style={styles.productMrp}>{inr(mrp)}</Text>}
      </View>
      {several && (inCart ? (
        <TouchableOpacity
          style={styles.optionLink}
          onPress={onShowOptions}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`See the ${noun}s of ${product.name} and what is in the cart`}
        >
          <Text style={styles.optionLinkText}>{options.length} {noun}s</Text>
          <View style={styles.chevronDown}><Icon name="chev" size={12} color={colors.marigoldDark} /></View>
        </TouchableOpacity>
      ) : (
        <Text style={styles.optionCount}>{options.length} {noun}s</Text>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize['2xl'], fontWeight: '800', color: colors.textPrimary },
  ordersBtn: { marginLeft: 'auto', marginRight: spacing[2], height: 34, justifyContent: 'center', paddingHorizontal: spacing[3], borderRadius: radii.full, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.white },
  ordersText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.brandBrown },
  cartBtn: { position: 'relative', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  cartBadge: { position: 'absolute', top: 0, right: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  cartBadgeText: { fontFamily: 'Inter', fontSize: 10, fontWeight: '800', color: colors.white },
  searchBar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing[5], marginBottom: spacing[3], backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, paddingHorizontal: spacing[4], height: 48 },
  searchIcon: { fontSize: 16, marginRight: spacing[2] },
  searchInput: { flex: 1, fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textPrimary },
  catListWrap: { flexGrow: 0, flexShrink: 0, height: 48 },
  catList: { paddingHorizontal: spacing[5], gap: spacing[2], alignItems: 'center' },
  productList: { flex: 1 },
  catChip: { height: 36, justifyContent: 'center', paddingHorizontal: spacing[4], borderRadius: radii.full, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight },
  catChipActive: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  catText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '600', color: colors.textSecondary },
  catTextActive: { color: colors.white },
  // Room under the last row, so the "Added to cart" bar never permanently covers a button.
  productGrid: { paddingHorizontal: spacing[5], paddingBottom: spacing[20] },
  productCard: { flex: 1, backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden', marginBottom: spacing[3] },
  productImage: { height: 120, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  productImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  productInfo: { padding: spacing[3] },
  productName: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '600', color: colors.textPrimary },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  productPrice: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '800', color: colors.brandBrown },
  fromText: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, color: colors.textMuted },
  optionCount: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  optionLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  optionLinkText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '800', color: colors.marigoldDark },
  chevronDown: { transform: [{ rotate: '90deg' }] },
  productMrp: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, color: colors.textMuted, textDecorationLine: 'line-through' },
  allergyWarn: { fontFamily: 'Inter', fontSize: 10, color: colors.warning, marginTop: 2 },
  addToCartBtn: { marginHorizontal: spacing[3], marginBottom: spacing[3], backgroundColor: colors.brandBrown, borderRadius: radii.md, paddingVertical: spacing[2], alignItems: 'center' },
  addToCartText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '700', color: colors.white },
  empty: { alignItems: 'center', paddingTop: spacing[12] },
  emptyText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, marginTop: spacing[3] },
});
