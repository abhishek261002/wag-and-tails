import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii } from '@wag/design-tokens';
import { Icon } from './Icon';

export interface QuantityStepperProps {
  quantity: number;
  onChange: (next: number) => void;
  /** What is being counted, for screen readers. */
  label: string;
  max?: number;
  /** 'solid' fills the width as a brown button (store cards); 'outline' is the compact one (cart rows). */
  tone?: 'solid' | 'outline';
  /** At 1, show a trash can instead of the minus sign, so it is clear that the next tap removes the product. */
  trashAtOne?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** − 2 + control. Going to 0 removes the product. */
export function QuantityStepper({ quantity, onChange, label, max = 20, tone = 'outline', trashAtOne, style }: QuantityStepperProps) {
  const solid = tone === 'solid';
  const ink = solid ? colors.white : colors.textPrimary;
  const atMax = quantity >= max;
  const removes = trashAtOne && quantity <= 1;
  return (
    <View style={[styles.row, solid ? styles.solid : styles.outline, style]}>
      <TouchableOpacity
        style={styles.btn}
        onPress={() => onChange(quantity - 1)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel={quantity <= 1 ? `Remove ${label} from cart` : `Decrease quantity of ${label}`}
      >
        {removes ? <Icon name="trash" size={16} color={solid ? colors.white : colors.error} /> : <Icon name="minus" size={16} color={ink} />}
      </TouchableOpacity>
      <Text style={[styles.value, { color: ink }]} accessibilityLiveRegion="polite" accessibilityLabel={`${quantity} in cart`}>{quantity}</Text>
      <TouchableOpacity
        style={[styles.btn, atMax && styles.off]}
        onPress={() => onChange(quantity + 1)}
        disabled={atMax}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
        accessibilityRole="button"
        accessibilityState={{ disabled: atMax }}
        accessibilityLabel={`Increase quantity of ${label}`}
      >
        <Icon name="plus" size={16} color={ink} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radii.md, height: 36 },
  solid: { backgroundColor: colors.brandBrown },
  outline: { borderWidth: 1.5, borderColor: colors.borderMedium, backgroundColor: colors.white, minWidth: 108 },
  btn: { width: 38, height: '100%', alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  value: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', minWidth: 24, textAlign: 'center' },
});
