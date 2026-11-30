import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Image, Animated } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, QuantityStepper, useCart, useFlyToCart, cartErrorMessage, MAX_PER_LINE } from '@wag/ui-mobile';
import { cart } from '../../src/store/cart';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { goBack } from '../../src/lib/nav';

export default function PartnerProductDetailScreen() {
  const { id: productId } = useLocalSearchParams<{ id: string }>();
  const [product, setProduct] = useState<any>(null);
  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const { count: cartCount, lines } = useCart(cart);
  const flyer = useFlyToCart();
  const imageRef = useRef<View>(null);
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));

  useEffect(() => {
    if (!productId) return;
    wagApi.store.getProduct(productId).then((p) => {
      setProduct(p);
      if (p.variants?.length > 0) setSelectedVariant(p.variants.find((v) => v.stockQty > 0) ?? p.variants[0]);
    }).catch(() => {});
  }, [productId]);

  // This size's quantity in the cart.
  const inCart = lines.find((l) => l.productId === product?.id && (l.variantId ?? null) === (selectedVariant?.id ?? null))?.quantity ?? 0;
  const stock: number = selectedVariant?.stockQty ?? MAX_PER_LINE;
  const changeQuantity = (next: number) => {
    if (!product) return;
    if (next > inCart) flyer.fly(imageRef.current, selectedVariant?.imageUrl ?? product.imageUrls?.[0]);
    cart.setQuantity(product.id, selectedVariant?.id, next, {
      productName: product.name,
      variantName: selectedVariant?.name ?? null,
      imageUrl: selectedVariant?.imageUrl ?? product.imageUrls?.[0] ?? null,
      unitPrice: Number(selectedVariant?.tradePrice ?? product.tradePrice),
      mrp: Number(selectedVariant?.mrp ?? product.mrp),
    }).catch((err) => Alert.alert('Cart not updated', cartErrorMessage(err)));
  };

  if (!product) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.textMuted, fontFamily: 'Inter' }}>Loading…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const tradePrice = Number(selectedVariant ? selectedVariant.tradePrice : product.tradePrice);
  const retailPrice = Number(selectedVariant ? selectedVariant.retailPrice : product.retailPrice);
  const mrp = Number(selectedVariant?.mrp ?? product.mrp);
  // At a 0% partner discount the price is the website's, shown with the same MRP and saving as the website.
  const isPartnerPrice = tradePrice < retailPrice;
  const struck = isPartnerPrice ? retailPrice : mrp;
  const saving = struck > tradePrice ? Math.round((1 - tradePrice / struck) * 100) : 0;
  const image = selectedVariant?.imageUrl ?? product.imageUrls?.[0];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <View ref={flyer.targetRef} collapsable={false}>
          <Animated.View style={{ transform: [{ scale: flyer.bounce }] }}>
            <TouchableOpacity style={styles.cartBtn} onPress={() => router.push('/store/cart' as any)} accessibilityLabel={`View cart, ${cartCount} items`}>
              <Icon name="bag" size={22} color={colors.textPrimary} />
              {cartCount > 0 && <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text></View>}
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View ref={imageRef} collapsable={false} style={styles.imageContainer}>
          {image
            ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            : <Icon name="bag" size={64} color={colors.textDisabled} />}
        </View>

        {isPartnerPrice && <View style={styles.tradeBadge}><Text style={styles.tradeText}>Partner price</Text></View>}
        <Text style={styles.productName}>{product.name}</Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>₹{tradePrice}</Text>
          {saving > 0 && <Text style={styles.mrp}>₹{struck}</Text>}
          {saving > 0 && (
            <View style={styles.discountBadge}>
              <Text style={styles.discountText}>{saving}% {isPartnerPrice ? 'below retail' : 'off'}</Text>
            </View>
          )}
        </View>
        {Number(product.reviewCount) > 0 && (
          <View style={styles.ratingRow}>
            <Icon name="star" size={13} color={colors.marigoldDark} variant="fill" />
            <Text style={styles.rating}>{product.rating} ({product.reviewCount} {Number(product.reviewCount) === 1 ? 'review' : 'reviews'})</Text>
          </View>
        )}

        {product.variants?.length > 1 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Size / Variant</Text>
            <View style={styles.variantsRow}>
              {product.variants.map((v: any) => (
                <TouchableOpacity
                  key={v.id}
                  style={[styles.variantChip, selectedVariant?.id === v.id && styles.variantChipActive]}
                  onPress={() => setSelectedVariant(v)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedVariant?.id === v.id }}
                >
                  <Text style={[styles.variantText, selectedVariant?.id === v.id && styles.variantTextActive]}>{v.name}</Text>
                  {v.stockQty === 0 && <Text style={styles.outOfStock}>Out of stock</Text>}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {product.description && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About this product</Text>
            <Text style={styles.description}>{product.description}</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerPrice}>
          <Text style={styles.footerPriceLabel}>{isPartnerPrice ? 'Partner price' : 'Price'}</Text>
          <Text style={styles.footerPriceValue}>₹{tradePrice}</Text>
        </View>
        {inCart > 0 ? (
          <>
            <QuantityStepper quantity={inCart} onChange={changeQuantity} label={product.name} max={Math.min(MAX_PER_LINE, stock)} trashAtOne style={styles.footerStepper} />
            <Button onPress={() => router.push('/store/cart' as any)} style={{ flex: 1 }}>View cart</Button>
          </>
        ) : (
          <Button
            onPress={() => changeQuantity(1)}
            style={{ flex: 1 }}
            disabled={selectedVariant?.stockQty === 0}
            leftIcon={selectedVariant?.stockQty === 0 ? undefined : <Icon name="bag" size={16} color={colors.white} />}
          >
            {selectedVariant?.stockQty === 0 ? 'Out of Stock' : 'Add to Cart'}
          </Button>
        )}
      </View>
      {flyer.overlay}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  imageContainer: { height: 260, backgroundColor: colors.white, borderRadius: radii['2xl'], alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  tradeBadge: { alignSelf: 'flex-start', backgroundColor: colors.successLight, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 3, marginBottom: spacing[2] },
  tradeText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.success },
  productName: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[2] },
  price: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.success },
  mrp: { fontFamily: 'Inter', fontSize: 16, color: colors.textMuted, textDecorationLine: 'line-through' },
  discountBadge: { backgroundColor: colors.successLight, borderRadius: radii.full, paddingHorizontal: spacing[2], paddingVertical: 3 },
  discountText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.success },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: spacing[4] },
  rating: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted },
  section: { marginBottom: spacing[4] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  variantsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  variantChip: { paddingHorizontal: spacing[4], paddingVertical: spacing[2], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  variantChipActive: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLight },
  variantText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  variantTextActive: { color: colors.brandBrown },
  outOfStock: { fontFamily: 'Inter', fontSize: 10, color: colors.error },
  description: { fontFamily: 'Inter', fontSize: 14, color: colors.textSecondary, lineHeight: 22 },
  cartBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  cartBadge: { position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  cartBadgeText: { fontFamily: 'Inter', fontSize: 10, fontWeight: '800', color: colors.white },
  footerStepper: { height: 48, minWidth: 120 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[5], paddingBottom: spacing[8], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.canvas },
  footerPrice: { alignItems: 'flex-start' },
  footerPriceLabel: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  footerPriceValue: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.success },
});
