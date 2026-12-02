import React, { useEffect, useRef } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Animated, AccessibilityInfo } from 'react-native';
import { router } from 'expo-router';
import { Icon, useCartCount } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { cart } from '../store/cart';
import { useAddedNotice } from '../store/addedNotice';

const SHOW_FOR_MS = 4000;

/** "Added to cart", at the bottom of the store page: what was added, and a way straight to the cart. */
export function AddedBar() {
  const item = useAddedNotice((s) => s.item);
  const hide = useAddedNotice((s) => s.hide);
  const count = useCartCount(cart);
  const rise = useRef(new Animated.Value(0)).current;
  const visible = !!item && count > 0;

  useEffect(() => {
    if (!item) return;
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    AccessibilityInfo.announceForAccessibility(`${item.productName} added to cart`);
    const t = setTimeout(hide, SHOW_FOR_MS);
    return () => clearTimeout(t);
  }, [item?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!visible) return null;

  const open = () => { hide(); router.push('/store/cart' as any); };

  return (
    <Animated.View style={[styles.bar, { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}>
      <View style={styles.photo}>
        {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.fill} resizeMode="contain" /> : <Icon name="bag" size={20} color={colors.brandBrown} />}
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <View style={styles.tick}><Icon name="check" size={10} color={colors.white} /></View>
          <Text style={styles.title}>Added to cart</Text>
        </View>
        {/* The size comes first so a long product name cannot cut it off. */}
        <Text style={styles.sub} numberOfLines={1}>{[item.variantName && item.variantName !== 'Standard' ? item.variantName : null, item.productName].filter(Boolean).join(' · ')}</Text>
      </View>
      <TouchableOpacity style={styles.button} onPress={open} accessibilityRole="button" accessibilityLabel={`View cart, ${count} item${count === 1 ? '' : 's'}`}>
        <Text style={styles.buttonText}>View cart ({count})</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: spacing[3], right: spacing[3], bottom: spacing[3], flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.brandBrown, borderRadius: radii.xl, padding: spacing[3], elevation: 10, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  photo: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.white, overflow: 'hidden', padding: 2, alignItems: 'center', justifyContent: 'center' },
  fill: { width: '100%', height: '100%' },
  text: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tick: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.white },
  sub: { fontFamily: 'Inter', fontSize: 12, color: colors.white, opacity: 0.8, marginTop: 2 },
  button: { backgroundColor: colors.white, borderRadius: radii.md, paddingHorizontal: spacing[3], paddingVertical: spacing[2] + 2 },
  buttonText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '800', color: colors.brandBrown },
});
