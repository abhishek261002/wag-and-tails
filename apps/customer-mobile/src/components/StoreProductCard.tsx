import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { colors, spacing } from '@wag/design-tokens';
import { Icon, Photo, useProductLines, describeOptions, inr, Press } from '@wag/ui-mobile';
import { cart } from '../store/cart';
import { rememberProduct } from '../lib/products';
import { reduceMotion } from '../hooks/useReduceMotion';
import { CartButton } from './CartButton';
import { useOptionDrawer } from './OptionDrawer';

/** Room for the stepper under the price: its height and the gap above it. */
const STEPPER_ROOM = 44;

type Fly = React.ComponentProps<typeof CartButton>['onFly'];

/**
 * A product in the store: photo with a Bestseller or "% off" badge, its category, name, price and a + button.
 * `width` fixes the size for the side-scrolling shelves; without it the card fills its grid column.
 * Once the product is in the cart its words slide up over the foot of the photo to make room for the stepper, so the
 * card keeps its height and nothing around it moves.
 */
export const StoreProductCard = React.memo(function StoreProductCard({ product, onFly, width }: { product: any; onFly: Fly; width?: number }) {
  const openDrawer = useOptionDrawer();
  const { price, mrp, from, several, noun, options } = describeOptions(product);
  const inCart = useProductLines(cart, product.id).length > 0;
  // Made only for cards that have been in the cart: a store full of idle animations scrolls badly.
  const up = useRef<Animated.Value | null>(null);
  const was = useRef(inCart);
  if (inCart && !up.current) up.current = new Animated.Value(was.current ? 1 : 0);
  useEffect(() => {
    if (was.current === inCart || !up.current) return;
    was.current = inCart;
    Animated.timing(up.current, { toValue: inCart ? 1 : 0, duration: reduceMotion() ? 0 : 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [inCart]);
  const raised = (by: number) => up.current && { transform: [{ translateY: up.current.interpolate({ inputRange: [0, 1], outputRange: [0, -by] }) }] };
  const pct = mrp > price ? Math.round((1 - price / mrp) * 100) : 0;
  return (
    <Press
      style={[styles.card, width ? { width } : styles.flex]}
      onPress={() => { rememberProduct(product); router.push({ pathname: '/store/[id]', params: { id: product.id } } as any); }}
      activeOpacity={0.9}
      accessibilityLabel={product.name}
    >
      <View style={styles.photo}>
        {/* Half as far as the words, so the photo stays centred in what is left of it. */}
        <Animated.View style={[styles.img, raised(STEPPER_ROOM / 2)]}>
          <Photo uri={product.imageUrls?.[0]} style={styles.img} recyclingKey={product.id} fallback={<Icon name="bag" size={32} color={colors.textDisabled} />} />
        </Animated.View>
        {product.isBestseller
          ? <View style={[styles.badge, styles.best]}><Text style={styles.badgeText}>Bestseller</Text></View>
          : pct >= 15 && <View style={[styles.badge, styles.off]}><Text style={styles.badgeText}>{pct}% off</Text></View>}
      </View>
      <Animated.View style={[styles.info, raised(STEPPER_ROOM)]}>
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
              <TouchableOpacity style={styles.optLink} onPress={() => openDrawer(product)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`See the ${noun}s of ${product.name} and what is in the cart`}>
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
          {/* Always kept free, so the price never wraps differently once the + has moved. */}
          <View style={styles.cornerSpace} />
        </View>
      </Animated.View>
      {/* A + square beside the price, then the stepper below it. */}
      <View style={styles.button} pointerEvents="box-none">
        <CartButton product={product} onFly={onFly} compact />
      </View>
    </Press>
  );
});

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 20, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden' },
  flex: { flex: 1 },
  // The line under the photo belongs to the words, so it moves with them.
  photo: { height: 149, backgroundColor: colors.white, overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 8, left: 8, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  best: { backgroundColor: colors.marigold },
  off: { backgroundColor: colors.success },
  badgeText: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '800', color: colors.white },
  info: { padding: 12, paddingTop: 10, flexGrow: 1, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.borderLight },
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
  button: { position: 'absolute', left: 12, right: 12, bottom: 12, height: 36 },
});
