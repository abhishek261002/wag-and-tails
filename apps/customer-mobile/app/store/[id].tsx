import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Animated } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { Button, Icon, Photo, Loaded, Bones, Bone, QuantityStepper, useCart, useFlyToCart, cartErrorMessage, MAX_PER_LINE, PageState, inr, BackArrow } from '@wag/ui-mobile';
import { cart } from '../../src/store/cart';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useCached } from '../../src/lib/cached';
import { knownProduct } from '../../src/lib/products';
import { goBack } from '../../src/lib/nav';

export default function ProductDetailScreen() {
  const { id: productId } = useLocalSearchParams<{ id: string }>();
  const { data, failed, refresh: load } = useCached<any>(productId ? `product:${productId}` : null, () => wagApi.client.get<any>(`/store/products/${productId}`));
  const pets = useCached<any[]>('pets', () => wagApi.pets.list(), { persist: true });
  // Opened from a list, the picture, name and price are known already; the sizes and the words follow.
  const [known] = useState(() => (productId ? (knownProduct(productId) as any) : undefined));
  const product = data ?? known ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const variants: any[] = product?.variants ?? [];
  const selectedVariant: any = variants.find((v) => v.id === picked) ?? variants.find((v) => v.stockQty > 0) ?? variants[0] ?? null;
  const { count: cartCount, lines } = useCart(cart);
  const flyer = useFlyToCart();
  const imageRef = useRef<View>(null);
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));
  // Allergy warnings against the customer's own pets.
  const petAllergies = (pets.data ?? []).flatMap((p: any) => (p.allergies ?? '').toLowerCase().split(/[,;]+/).map((a: string) => a.trim()));
  const matches: string[] = (product?.allergyWarnings ?? []).filter((w: string) => petAllergies.some((a: string) => a && w.toLowerCase().includes(a)));
  const allergyWarning = matches.length > 0 ? `Contains: ${matches.join(', ')} — may not be suitable for one of your pets` : null;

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
      unitPrice: Number(selectedVariant?.retailPrice ?? product.retailPrice),
      mrp: Number(selectedVariant?.mrp ?? product.mrp),
    }).catch((err) => Alert.alert('Cart not updated', cartErrorMessage(err)));
  };

  if (!product) {
    return <PageState failed={failed} onRetry={load} onBack={() => goBack()} what="this product" />;
  }

  const price = selectedVariant ? Number(selectedVariant.retailPrice) : Number(product.retailPrice);
  const mrp = selectedVariant ? Number(selectedVariant.mrp) : Number(product.mrp);
  const hasDiscount = mrp > price;
  const image = selectedVariant?.imageUrl ?? product.imageUrls?.[0];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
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
        {/* Image */}
        <View ref={imageRef} collapsable={false} style={styles.imageContainer}>
          {image
            ? <Photo uri={image} style={{ width: '100%', height: '100%' }} fit="contain" tint={colors.white} priority="high" />
            : <Icon name="bag" size={64} color={colors.textDisabled} />}
        </View>

        {/* Allergy warning */}
        {allergyWarning && (
          <View style={styles.allergyBanner}>
            <Icon name="alert" size={18} color={colors.error} />
            <Text style={styles.allergyText}>{allergyWarning}</Text>
          </View>
        )}

        {/* Title & price */}
        <Text style={styles.productName}>{product.name}</Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{inr(price)}</Text>
          {hasDiscount && <Text style={styles.mrp}>{inr(mrp)}</Text>}
          {hasDiscount && (
            <View style={styles.discountBadge}>
              <Text style={styles.discountText}>{Math.round((1 - price/mrp)*100)}% off</Text>
            </View>
          )}
        </View>
        {Number(product.reviewCount) > 0 && (
          <View style={styles.ratingRow}>
            <Icon name="star" size={15} color={colors.marigold} variant="fill" />
            <Text style={styles.rating}>{product.rating} ({product.reviewCount} {Number(product.reviewCount) === 1 ? 'review' : 'reviews'})</Text>
          </View>
        )}

        <Loaded ready={!!data || failed} placeholder={<MoreBones />}>
        {/* Variants */}
        {product.variants?.length > 1 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Size / Variant</Text>
            <View style={styles.variantsRow}>
              {product.variants.map((v: any) => (
                <TouchableOpacity
                  key={v.id}
                  style={[styles.variantChip, selectedVariant?.id === v.id && styles.variantChipActive]}
                  onPress={() => setPicked(v.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedVariant?.id === v.id }}
                >
                  <Text style={[styles.variantText, selectedVariant?.id === v.id && styles.variantTextActive]}>
                    {v.name}
                  </Text>
                  {v.stockQty === 0 && <Text style={styles.outOfStock}>Out of stock</Text>}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Description */}
        {product.description && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About this product</Text>
            <Text style={styles.description}>{product.description}</Text>
          </View>
        )}

        {/* Tags */}
        {product.tags?.length > 0 && (
          <View style={styles.tagsRow}>
            {product.tags.map((tag: string) => (
              <View key={tag} style={styles.tag}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
          </View>
        )}
        </Loaded>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerPrice}>
          <Text style={styles.footerPriceLabel}>Price</Text>
          <Text style={styles.footerPriceValue}>{inr(price)}</Text>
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

/** Where the sizes and the description are about to be. */
const MoreBones = () => (
  <Bones what="the details" style={{ gap: 12, paddingTop: 4 }}>
    <Bone w={110} h={15} /><Bone w="100%" h={12} /><Bone w="92%" h={12} /><Bone w="60%" h={12} />
  </Bones>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  imageContainer: { height: 260, backgroundColor: colors.white, borderRadius: radii['2xl'], alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  allergyBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.errorLight, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[4] },
  allergyText: { flex: 1, fontFamily: 'Inter', fontSize: 14, color: colors.error, fontWeight: '600' },
  productName: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[2] },
  price: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.brandBrown },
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
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  tag: { backgroundColor: colors.biscuitLight, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 4 },
  tagText: { fontFamily: 'Inter', fontSize: 12, color: colors.brandBrown, fontWeight: '600' },
  cartBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  cartBadge: { position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  cartBadgeText: { fontFamily: 'Inter', fontSize: 10, fontWeight: '800', color: colors.white },
  footerStepper: { height: 48, minWidth: 120 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[5], paddingBottom: spacing[8], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.canvas },
  footerPrice: { alignItems: 'flex-start' },
  footerPriceLabel: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  footerPriceValue: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.brandBrown },
});
