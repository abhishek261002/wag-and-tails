import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaView } from '../../src/components/Screen';
import {
  Button, Icon, Skeleton, CartRow, SavingsBanner, SuggestionStrip, useCart, useCartSuggestions, useHoldScroll,
  cartSavings, cartErrorMessage, inr, type CartLine, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { cart } from '../../src/store/cart';
import { OptionDrawerProvider } from '../../src/components/OptionDrawer';
import { rememberProduct } from '../../src/lib/products';
import { CartButton } from '../../src/components/CartButton';
import { goBack, goTab } from '../../src/lib/nav';

export default function CartScreen() {
  const { lines, count, subtotal, loading, saving } = useCart(cart);
  const [failed, setFailed] = useState(false);
  const insets = useSafeAreaInsets();

  const load = useCallback(() => {
    setFailed(false);
    cart.refresh().catch(() => setFailed(true));
  }, []);
  useFocusEffect(load);

  const suggestions = useCartSuggestions<any>(
    () => wagApi.store.listProducts({ page: 1, pageSize: 20 }).then((r) => r.data),
    lines,
    !loading && lines.length > 0,
  );
  const keep = useHoldScroll();
  const openProduct = (id: string) => router.push({ pathname: '/store/[id]', params: { id } } as any);

  const change = (line: CartLine, quantity: number) => {
    cart.setQuantity(line.productId, line.variantId, quantity)
      .catch((err) => Alert.alert('Cart not updated', cartErrorMessage(err)));
  };

  return (
    <OptionDrawerProvider onCartPage>
    {/* The footer covers the bottom safe area itself, so its white reaches the screen's edge. */}
    <SafeAreaView style={styles.safe} edges={lines.length > 0 ? ['top', 'left', 'right'] : undefined}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>My Cart</Text>
        <View style={{ width: 50 }} />
      </View>

      <FlatList
        {...keep.list}
        data={lines}
        keyExtractor={(l) => l.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <CartRow line={item} onChange={(q) => change(item, q)} onOpen={() => openProduct(item.productId)} priceColor={colors.brandBrown} />}
        ListHeaderComponent={lines.length > 0 ? <SavingsBanner amount={cartSavings(lines)} /> : null}
        ListFooterComponent={lines.length > 0 ? (
          <SuggestionStrip
            products={suggestions}
            priceOf={(p) => Number(p.retailPrice)}
            priceColor={colors.brandBrown}
            onOpen={(p) => { rememberProduct(p); openProduct(p.id); }}
            // The drawer of sizes can stay open a long while, so the page is held again at the moment the cart changes.
            renderAction={(p) => <CartButton product={p} onFly={() => {}} onBeforeChange={keep.hold} />}
            onTouch={keep.hold}
          />
        ) : null}
        ListEmptyComponent={
          failed ? (
            <TouchableOpacity style={styles.empty} onPress={load} accessibilityRole="button">
              <Text style={styles.emptyText}>Could not load your cart. Tap to try again.</Text>
            </TouchableOpacity>
          ) : loading ? (
            <Skeleton kind="rows" what="your cart" />
          ) : (
            <View style={styles.empty}>
              <Icon name="bag" size={44} color={colors.textDisabled} />
              <Text style={styles.emptyText}>Your cart is empty</Text>
              <TouchableOpacity onPress={() => goTab('/(tabs)/store')}>
                <Text style={styles.shopLink}>Browse products</Text>
              </TouchableOpacity>
            </View>
          )
        }
      />

      {lines.length > 0 && (
        <View style={[styles.footer, { paddingBottom: spacing[5] + insets.bottom }]}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal ({count} {count === 1 ? 'item' : 'items'})</Text>
            <Text style={styles.totalValue}>{inr(subtotal)}</Text>
          </View>
          {/* Wait for changes to be saved, so checkout prices the cart that is on screen. */}
          <Button onPress={() => router.push('/store/checkout' as any)} loading={saving} fullWidth>
            Proceed to checkout
          </Button>
        </View>
      )}
    </SafeAreaView>
    </OptionDrawerProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  list: { padding: spacing[4], gap: spacing[3] },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: 16, color: colors.textMuted, marginTop: spacing[3] },
  shopLink: { fontFamily: 'Inter', fontSize: 15, color: colors.marigoldDark, fontWeight: '700', marginTop: spacing[2] },
  footer: { padding: spacing[5], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white, gap: spacing[3] },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted },
  totalValue: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.brandBrown },
});
