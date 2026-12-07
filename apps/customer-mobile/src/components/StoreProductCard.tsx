import React, { useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { router } from 'expo-router';
import { colors, spacing } from '@wag/design-tokens';
import { Icon, useProductLines, describeOptions, inr } from '@wag/ui-mobile';
import { cart } from '../store/cart';
import { CartButton, type CartButtonControls } from './CartButton';

type Fly = React.ComponentProps<typeof CartButton>['onFly'];

/**
 * A product in the store: photo with a Bestseller or "% off" badge, its category, name, price and a + button.
 * `width` fixes the size for the side-scrolling shelves; without it the card fills its grid column.
 */
export function StoreProductCard({ product, onFly, width }: { product: any; onFly: Fly; width?: number }) {
  const button = useRef<CartButtonControls>(null);
  const { price, mrp, from, several, noun, options } = describeOptions(product);
  const inCart = useProductLines(cart, product.id).length > 0;
  const pct = mrp > price ? Math.round((1 - price / mrp) * 100) : 0;
  return (
    <TouchableOpacity
      style={[styles.card, width ? { width } : styles.flex]}
      onPress={() => router.push({ pathname: '/store/[id]', params: { id: product.id } } as any)}
      activeOpacity={0.9}
      accessibilityLabel={product.name}
    >
      <View style={styles.photo}>
        {product.imageUrls?.[0]
          ? <Image source={{ uri: product.imageUrls[0] }} style={styles.img} />
          : <Icon name="bag" size={32} color={colors.textDisabled} />}
        {product.isBestseller
          ? <View style={[styles.badge, styles.best]}><Text style={styles.badgeText}>Bestseller</Text></View>
          : pct >= 15 && <View style={[styles.badge, styles.off]}><Text style={styles.badgeText}>{pct}% off</Text></View>}
      </View>
      <View style={styles.info}>
        <Text style={styles.cat} numberOfLines={1}>{product.category?.name ?? ''}</Text>
        <Text style={styles.name} numberOfLines={2}>{product.name}</Text>
        <View style={styles.bottom}>
          <View style={{ flex: 1 }}>
            <View style={styles.priceRow}>
              {from && <Text style={styles.from}>From</Text>}
              <Text style={styles.price}>{inr(price)}</Text>
              {mrp > price && <Text style={styles.mrp}>{inr(mrp)}</Text>}
            </View>
            {several && (inCart ? (
              <TouchableOpacity style={styles.optLink} onPress={() => button.current?.openDrawer()} hitSlop={8} accessibilityRole="button" accessibilityLabel={`See the ${noun}s of ${product.name} and what is in the cart`}>
                <Text style={styles.optLinkText}>{options.length} {noun}s</Text>
                <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chev" size={11} color={colors.marigoldDark} /></View>
              </TouchableOpacity>
            ) : <Text style={styles.opt}>{options.length} {noun}s</Text>)}
            {product.allergyWarnings?.length > 0 && (
              <View style={styles.allergyRow}>
                <Icon name="alert" size={11} color={colors.warning} />
                <Text style={styles.allergy} numberOfLines={1}>{product.allergyWarnings.join(', ')}</Text>
              </View>
            )}
          </View>
          {/* One button for the card's whole life (its drawer must survive the first add): a + square beside the price, then the stepper below it. */}
          {!inCart && <View style={styles.cornerSpace} />}
        </View>
        <View style={inCart ? styles.stepperRow : styles.corner}>
          <CartButton product={product} onFly={onFly} controls={button} compact />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 20, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden' },
  flex: { flex: 1 },
  photo: { height: 150, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  img: { width: '100%', height: '100%', resizeMode: 'cover' },
  badge: { position: 'absolute', top: 8, left: 8, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  best: { backgroundColor: colors.marigold },
  off: { backgroundColor: colors.success },
  badgeText: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '800', color: colors.white },
  info: { padding: 12, paddingTop: 10, flex: 1 },
  cat: { fontFamily: 'Inter', fontSize: 9.5, fontWeight: '800', letterSpacing: 1.1, textTransform: 'uppercase', color: colors.marigoldDark },
  name: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textPrimary, lineHeight: 17, marginTop: 3, minHeight: 34 },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing[2] },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' },
  from: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  price: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  mrp: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, textDecorationLine: 'line-through' },
  opt: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  optLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  optLinkText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '800', color: colors.marigoldDark },
  allergyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  allergy: { flex: 1, fontFamily: 'Inter', fontSize: 10, color: colors.warning },
  cornerSpace: { width: 42, height: 36 },
  corner: { position: 'absolute', right: 12, bottom: 12 },
  stepperRow: { alignItems: 'stretch' },
});
