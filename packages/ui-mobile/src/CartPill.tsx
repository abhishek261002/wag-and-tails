import React, { useEffect, useRef } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Animated, AccessibilityInfo } from 'react-native';
import { colors, radii } from '@wag/design-tokens';
import { Icon } from './Icon';
import { useCart, type Cart } from './cart';

/** The bottom padding a list needs so its last row is not left under the pill. */
export const CART_PILL_SPACE = 104;

/**
 * The cart, floating in the middle just above the tab bar: the last product added, "Cart" and how many items. It rises
 * when the first product goes in and is gone when the cart is empty. `targetRef` and `bounce` are useFlyToCart's, so an
 * added product flies into it.
 */
export function CartPill({ cart, onPress, targetRef, bounce }: {
  cart: Cart;
  onPress: () => void;
  targetRef: React.RefObject<View | null>;
  bounce: Animated.Value;
}) {
  const { lines, count } = useCart(cart);
  const rise = useRef(new Animated.Value(0)).current;
  const before = useRef<number | null>(null);
  const some = count > 0;

  useEffect(() => {
    if (!some) return rise.setValue(0);
    Animated.spring(rise, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }).start();
  }, [some, rise]);
  useEffect(() => {
    if (before.current !== null && count > before.current) {
      AccessibilityInfo.announceForAccessibility(`Added to cart. ${count} ${count === 1 ? 'item' : 'items'} in the cart`);
    }
    before.current = count;
  }, [count]);

  const photo = [...lines].reverse().find((l) => l.imageUrl)?.imageUrl;
  return (
    <View style={styles.place} pointerEvents="box-none">
      {/* Always there, even with an empty cart: the first product added needs somewhere to fly to. */}
      <View ref={targetRef} collapsable={false} style={styles.target} pointerEvents="box-none">
        {some && (
          <Animated.View
            style={{
              opacity: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [50, 0] }) },
                { scale: bounce.interpolate({ inputRange: [0, 1, 1.4], outputRange: [0, 1, 1.12] }) },
              ],
            }}
          >
            <TouchableOpacity style={styles.pill} activeOpacity={0.9} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
              <View style={styles.photo}>
                {photo ? <Image source={{ uri: photo }} style={styles.fill} resizeMode="cover" /> : <Icon name="bag" size={20} color={colors.brandBrown} />}
              </View>
              <View>
                <Text style={styles.title}>Cart</Text>
                <Text style={styles.sub}>{count} {count === 1 ? 'item' : 'items'}</Text>
              </View>
            </TouchableOpacity>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center' },
  target: { minWidth: 64, minHeight: 64, alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 12, height: 64, paddingLeft: 10, paddingRight: 24, borderRadius: radii.full,
    backgroundColor: colors.brandBrown, borderWidth: 4, borderColor: colors.white,
    elevation: 10, shadowColor: '#4A1E0B', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 5 },
  },
  photo: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.white, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { width: '100%', height: '100%' },
  title: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.white, lineHeight: 20 },
  sub: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '600', color: '#F6DCC6', lineHeight: 16 },
});
