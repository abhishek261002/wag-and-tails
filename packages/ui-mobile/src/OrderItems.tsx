import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '@wag/design-tokens';
import { Icon } from './Icon';
import { Photo } from './Photo';
import { inr } from './bill';
import { shortProductName } from './productName';

export interface OrderItem { id: string; productName: string; variantName?: string | null; imageUrl?: string | null; quantity: number; totalPrice: number | string }

/** The products of a store order: photo, short name, a small line of detail, price. A screen reader gets the full name. */
export function OrderItems({ items, priceColor = colors.brandBrown }: { items: OrderItem[]; priceColor?: string }) {
  return (
    <View style={styles.card}>
      {items.map((item, i) => {
        const { title, detail } = shortProductName(item.productName, item.variantName);
        return (
          <View key={item.id} style={[styles.row, i > 0 && styles.divided]} accessible accessibilityLabel={`${item.productName}, quantity ${item.quantity}, ${inr(Number(item.totalPrice))}`}>
            <Photo uri={item.imageUrl} style={styles.photo} fallback={<Icon name="bag" size={22} color={colors.textDisabled} />} />
            <View style={styles.words}>
              <Text style={styles.title} numberOfLines={2}>{title}</Text>
              <Text style={styles.detail} numberOfLines={2}>{[`Qty ${item.quantity}`, detail].filter(Boolean).join('  ·  ')}</Text>
            </View>
            <Text style={[styles.price, { color: priceColor }]}>{inr(Number(item.totalPrice))}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radii.xl, paddingHorizontal: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[4] },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  photo: { width: 56, height: 56, borderRadius: radii.md, backgroundColor: colors.biscuitLight, overflow: 'hidden' },
  words: { flex: 1, gap: 4 },
  title: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.textPrimary },
  detail: { fontFamily: 'Inter', fontSize: 12.5, lineHeight: 17, color: colors.textMuted },
  price: { fontFamily: 'Inter', fontSize: 14.5, fontWeight: '700' },
});
