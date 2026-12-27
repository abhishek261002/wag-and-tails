import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing, AccessibilityInfo } from 'react-native';
import { colors, radii } from '@wag/design-tokens';
import { Icon } from './Icon';
import { Photo } from './Photo';
import { useCart, type Cart } from './cart';

/** The bottom padding a list needs so its last row is not left under the pill. */
export const CART_PILL_SPACE = 104;
/** Far enough down to be behind the tab bar. */
const AWAY = 96;

/**
 * The cart, floating in the middle just above the tab bar: the last product added, "Cart" and how many items. It rises
 * when the first product goes in and sinks away when the cart is empty. `targetRef` and `bounce` are useFlyToCart's, so
 * an added product flies into it.
 */
export const CartPill = React.memo(function CartPill({ cart, onPress, targetRef, bounce }: {
  cart: Cart;
  onPress: () => void;
  targetRef: React.RefObject<View | null>;
  bounce: Animated.Value;
}) {
  const { lines, count } = useCart(cart);
  const some = count > 0;
  // Already there when the screen opens: nothing to announce with a movement.
  const [away] = useState(() => new Animated.Value(some ? 0 : AWAY));
  const [present, setPresent] = useState(some);
  if (some && !present) setPresent(true);
  const before = useRef<number | null>(null);
  const still = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { still.current = v; }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { still.current = v; });
    return () => sub.remove();
  }, []);

  // Moves only, no fade: a see-through view with a shadow flickers on Android.
  useEffect(() => {
    const move = Animated.timing(away, {
      toValue: some ? 0 : AWAY,
      duration: still.current ? 0 : some ? 260 : 200,
      easing: some ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    move.start(({ finished }) => { if (finished && !some) setPresent(false); });
    return () => move.stop();
  }, [some, away]);
  useEffect(() => {
    if (before.current !== null && count > before.current) {
      AccessibilityInfo.announceForAccessibility(`Added to cart. ${count} ${count === 1 ? 'item' : 'items'} in the cart`);
    }
    before.current = count;
  }, [count]);

  // While it sinks away it still says what it said last.
  const last = useRef<{ count: number; photo?: string | null }>({ count: 1 });
  if (some) last.current = { count, photo: [...lines].reverse().find((l) => l.imageUrl)?.imageUrl };
  const { count: items, photo } = last.current;
  return (
    <View style={styles.place} pointerEvents="box-none">
      {/* Always there, even with an empty cart: the first product added needs somewhere to fly to. */}
      <View ref={targetRef} collapsable={false} style={styles.target} pointerEvents="box-none">
        {present && (
          <Animated.View
            pointerEvents={some ? 'auto' : 'none'}
            style={{
              transform: [
                { translateY: away },
                { scale: bounce.interpolate({ inputRange: [0, 1, 1.4], outputRange: [0, 1, 1.12] }) },
              ],
            }}
          >
            <TouchableOpacity style={styles.pill} activeOpacity={0.9} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open cart, ${items} ${items === 1 ? 'item' : 'items'}`}>
              <View style={styles.photo}>
                <Photo uri={photo} style={styles.fill} tint={colors.white} fallback={<Icon name="bag" size={20} color={colors.brandBrown} />} />
              </View>
              <View>
                <Text style={styles.title}>Cart</Text>
                <Text style={styles.sub}>{items} {items === 1 ? 'item' : 'items'}</Text>
              </View>
            </TouchableOpacity>
          </Animated.View>
        )}
      </View>
    </View>
  );
});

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
