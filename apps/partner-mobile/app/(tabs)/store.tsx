import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, ActivityIndicator, Animated } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Icon, useFlyToCart, useProductLines, describeOptions, partnerPrices, inr } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { cart } from '../../src/store/cart';
import { CartButton, type CartButtonControls } from '../../src/components/CartButton';
import { CartCountBadge } from '../../src/components/CartCountBadge';
import { AddedBar } from '../../src/components/AddedBar';
import { useAddedNotice } from '../../src/store/addedNotice';

const PAGE_SIZE = 20;

export default function PartnerStoreScreen() {
  const [products, setProducts] = useState<any[]>([]);
  const flyer = useFlyToCart();
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const nextPage = useRef(2);
  const fetchingMore = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const prods = await wagApi.store.listProducts({ page: 1, pageSize: PAGE_SIZE });
      setProducts(prods.data);
      setTotal(prods.total);
      nextPage.current = 2;
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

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
    try {
      const res = await wagApi.store.listProducts({ page: nextPage.current, pageSize: PAGE_SIZE });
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

  // The plugin's "Partner discount %" decides this. At 0 partners pay the website's price, so nothing claims otherwise.
  const partnerPrices = products.some((p) => Number(p.tradePrice) < Number(p.retailPrice));

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>Partner Store</Text>
        {partnerPrices && <View style={styles.tradeBadge}><Text style={styles.tradeText}>Partner prices</Text></View>}
        <View ref={flyer.targetRef} collapsable={false}>
          <Animated.View style={{ transform: [{ scale: flyer.bounce }] }}>
            <TouchableOpacity style={styles.cartBtn} onPress={() => router.push('/store/cart' as any)} accessibilityLabel="Open cart">
              <Icon name="bag" size={20} color={colors.textPrimary} />
              <CartCountBadge style={styles.cartBadge} textStyle={styles.cartBadgeText} />
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>
      <View style={styles.subRow}>
        <Text style={styles.tradeSub}>Grooming supplies and pet products{partnerPrices ? ' at partner prices' : ''}</Text>
        <TouchableOpacity style={styles.ordersBtn} onPress={() => router.push('/store/orders' as any)} accessibilityRole="button">
          <Text style={styles.ordersText}>My orders</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={products}
        numColumns={2}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={{ gap: spacing[3] }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: spacing[4] }} color={colors.brandBrown} /> : null}
        ListEmptyComponent={
          loading ? <ActivityIndicator style={{ marginTop: spacing[10] }} color={colors.brandBrown} />
          : failed ? (
            <TouchableOpacity onPress={load} accessibilityRole="button"><Text style={styles.emptyText}>Could not load products. Tap to try again.</Text></TouchableOpacity>
          ) : <Text style={styles.emptyText}>No products yet</Text>
        }
        renderItem={({ item: p }) => <ProductCard product={p} onFly={flyer.fly} />}
      />
      <AddedBar />
      {flyer.overlay}
    </SafeAreaView>
  );
}

function ProductCard({ product: p, onFly }: { product: any; onFly: React.ComponentProps<typeof CartButton>['onFly'] }) {
  const button = useRef<CartButtonControls>(null);
  // With several sizes the price shown is the cheapest, and says so. Once one is in the cart, the count of sizes opens the drawer.
  const { price, mrp, from, several, noun, options } = describeOptions(p, partnerPrices);
  const inCart = useProductLines(cart, p.id).length > 0;
  return (
    <TouchableOpacity style={styles.productCard} onPress={() => router.push({ pathname: '/store/[id]', params: { id: p.id } } as any)} accessibilityLabel={`View ${p.name}`}>
      <View style={styles.productImg}>
        {p.imageUrls?.[0]
          ? <Image source={{ uri: p.imageUrls[0] }} style={{ width: '100%', height: '100%', resizeMode: 'cover' }} />
          : <Icon name="bag" size={28} color={colors.textDisabled} />}
      </View>
      <View style={styles.productInfo}>
        <Text style={styles.productName} numberOfLines={2}>{p.name}</Text>
        <View style={styles.priceRow}>
          {from && <Text style={styles.fromText}>From</Text>}
          <Text style={styles.tradePrice}>{inr(price)}</Text>
          {/* Struck through: the website price when partners pay less, otherwise the MRP, as the website shows it. */}
          {mrp > 0 && <Text style={styles.retailPrice}>{inr(mrp)}</Text>}
        </View>
        {several && (inCart ? (
          <TouchableOpacity
            style={styles.optionLink}
            onPress={() => button.current?.openDrawer()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`See the ${noun}s of ${p.name} and what is in the cart`}
          >
            <Text style={styles.optionLinkText}>{options.length} {noun}s</Text>
            <View style={styles.chevronDown}><Icon name="chev" size={12} color={colors.marigoldDark} /></View>
          </TouchableOpacity>
        ) : (
          <Text style={styles.optionCount}>{options.length} {noun}s</Text>
        ))}
      </View>
      <CartButton product={p} onFly={onFly} controls={button} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: spacing[10] },
  safe: { flex: 1, backgroundColor: colors.canvas },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[2], gap: spacing[2] },
  title: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, flex: 1 },
  tradeBadge: { backgroundColor: colors.successLight, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 3 },
  tradeText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.success },
  cartBtn: { position: 'relative', width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  cartBadge: { position: 'absolute', top: 0, right: 0, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  cartBadgeText: { fontSize: 9, fontWeight: '800', color: colors.white },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[5], marginBottom: spacing[3] },
  tradeSub: { flex: 1, fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  ordersBtn: { height: 34, justifyContent: 'center', paddingHorizontal: spacing[3], borderRadius: radii.full, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.white },
  ordersText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.brandBrown },
  grid: { paddingHorizontal: spacing[4], paddingBottom: spacing[20] },
  productCard: { flex: 1, backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden', marginBottom: spacing[3] },
  productImg: { height: 110, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  productInfo: { padding: spacing[3] },
  productName: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[1] },
  tradePrice: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.success },
  retailPrice: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, textDecorationLine: 'line-through' },
  fromText: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  optionCount: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  optionLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  optionLinkText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '800', color: colors.marigoldDark },
  chevronDown: { transform: [{ rotate: '90deg' }] },
  addBtn: { marginHorizontal: spacing[3], marginBottom: spacing[3], backgroundColor: colors.brandBrown, borderRadius: radii.md, paddingVertical: spacing[2], alignItems: 'center' },
  addBtnText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.white },
});
