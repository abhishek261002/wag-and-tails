import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon } from './Icon';
import { Photo } from './Photo';
import { QuantityStepper } from './QuantityStepper';
import { inr } from './bill';
import { MAX_PER_LINE, type CartLine } from './cart';

export interface CartRowProps {
  line: CartLine;
  onChange: (quantity: number) => void;
  /** Tapping the photo or the name opens the product. */
  onOpen: () => void;
  priceColor?: string;
}

/** One product in the cart, with "Remove" under a line. A removed one fades out first, then leaves the cart. */
export function CartRow({ line, onChange, onOpen, priceColor = colors.brandBrown }: CartRowProps) {
  const name = line.productName || 'Product';
  const seen = useRef(new Animated.Value(1)).current;
  const going = useRef(false);
  const still = useRef(false);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((v) => { still.current = v; }).catch(() => {}); }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const change = (quantity: number) => {
    if (going.current) return;
    if (quantity > 0 || still.current) return onChange(quantity);
    going.current = true;
    Animated.timing(seen, { toValue: 0, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
      latest.current(0);
      // Still here a moment later: it was not removed after all, so show it again.
      timer.current = setTimeout(() => { going.current = false; seen.setValue(1); }, 600);
    });
  };

  return (
    <Animated.View style={[styles.card, { opacity: seen }]}>
      <View style={styles.body}>
        <TouchableOpacity style={styles.image} onPress={onOpen} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`View ${name}`}>
          <Photo uri={line.imageUrl} style={styles.photo} fallback={<Icon name="bag" size={28} color={colors.textDisabled} />} />
        </TouchableOpacity>
        <View style={styles.info}>
          {/* Only the name and size open the product: the price row holds the quantity buttons. */}
          <TouchableOpacity onPress={onOpen} activeOpacity={0.7} accessibilityRole="link">
            <Text style={styles.name} numberOfLines={2}>{name}</Text>
            {!!line.variantName && line.variantName !== 'Standard' && <Text style={styles.variant}>{line.variantName}</Text>}
          </TouchableOpacity>
          <View style={styles.bottom}>
            <View>
              <Text style={[styles.price, { color: priceColor }]}>{inr(Number(line.unitPrice) * line.quantity)}</Text>
              {line.quantity > 1 && <Text style={styles.each}>{inr(line.unitPrice)} each</Text>}
            </View>
            <QuantityStepper quantity={line.quantity} onChange={change} label={name} max={MAX_PER_LINE} />
          </View>
        </View>
      </View>
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.remove}
          onPress={() => change(0)}
          hitSlop={{ top: 8, bottom: 8, left: 16, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name} from cart`}
        >
          <Icon name="trash" size={14} color={colors.error} />
          <Text style={styles.removeText}>Remove</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[3], borderWidth: 1, borderColor: colors.borderLight },
  body: { flexDirection: 'row', gap: spacing[3] },
  image: { width: 68, height: 68, borderRadius: radii.lg, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', alignSelf: 'center' },
  photo: { width: '100%', height: '100%' },
  info: { flex: 1, minWidth: 0 },
  name: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary, lineHeight: 19 },
  variant: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing[2], gap: spacing[2] },
  price: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800' },
  each: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', borderTopWidth: 1, borderTopColor: colors.borderLight, marginTop: spacing[3], paddingTop: spacing[2] },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: spacing[2], paddingVertical: 2 },
  removeText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.error },
});
