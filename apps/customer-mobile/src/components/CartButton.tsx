import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { Icon, QuantityStepper, useProductLines, cartErrorMessage, MAX_PER_LINE } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { cart } from '../store/cart';

interface Props {
  product: any;
  /** Starts the fly-to-cart animation from this button. */
  onFly: (source: View | null, imageUrl?: string | null) => void;
}

/** The button under a product in the store grid: "+ Cart", then "Added", then − quantity +. */
export function CartButton({ product, onFly }: Props) {
  const ref = useRef<View>(null);
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const mine = useProductLines(cart, product.id);
  const total = mine.reduce((n, l) => n + l.quantity, 0);
  const variants: any[] = product.variants ?? [];
  // The size "+ Cart" adds when nothing is in the cart yet: the cheapest one in stock, which is the price on the card.
  const first = variants.filter((v) => v.stockQty > 0).sort((a, b) => Number(a.retailPrice) - Number(b.retailPrice))[0];
  const soldOut = variants.length > 0 && !first;

  const save = (job: Promise<unknown>) => job.catch((err) => Alert.alert('Cart not updated', cartErrorMessage(err)));
  const change = (variantId: string | null, current: number, next: number) => {
    if (next > current) onFly(ref.current, product.imageUrls?.[0]);
    const variant = variants.find((v) => v.id === variantId);
    save(cart.setQuantity(product.id, variantId, next, {
      productName: product.name,
      variantName: variant?.name ?? null,
      imageUrl: product.imageUrls?.[0] ?? null,
      unitPrice: Number(variant?.retailPrice ?? product.retailPrice),
      mrp: Number(variant?.mrp ?? product.mrp),
    }));
  };

  const addFirst = () => {
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 900);
    change(first?.id ?? null, 0, 1);
  };

  let content: React.ReactNode;
  if (added && total > 0) {
    content = (
      <View style={[styles.button, styles.done]} accessibilityLiveRegion="polite">
        <Icon name="check" size={16} color={colors.white} />
        <Text style={styles.text}>Added</Text>
      </View>
    );
  } else if (mine.length === 1) {
    const line = mine[0]!;
    const stock = variants.find((v) => v.id === line.variantId)?.stockQty;
    content = (
      <QuantityStepper
        tone="solid"
        trashAtOne
        quantity={line.quantity}
        label={product.name}
        max={Math.min(MAX_PER_LINE, stock ?? MAX_PER_LINE)}
        onChange={(next) => change(line.variantId, line.quantity, next)}
      />
    );
  } else if (mine.length > 1) {
    // Several sizes of this product are in the cart: − and + would not say which one, so the cart handles it.
    content = (
      <TouchableOpacity style={styles.button} onPress={() => router.push('/store/cart' as any)} accessibilityRole="button" accessibilityLabel={`${total} of ${product.name} in cart. Open cart`}>
        <Text style={styles.text}>{total} in cart · View</Text>
      </TouchableOpacity>
    );
  } else {
    content = (
      <TouchableOpacity
        style={[styles.button, soldOut && styles.off]}
        onPress={addFirst}
        disabled={soldOut}
        accessibilityRole="button"
        accessibilityLabel={soldOut ? `${product.name} is out of stock` : `Add ${product.name} to cart`}
      >
        <Text style={styles.text}>{soldOut ? 'Out of stock' : '+ Cart'}</Text>
      </TouchableOpacity>
    );
  }

  return <View ref={ref} collapsable={false} style={styles.slot}>{content}</View>;
}

const styles = StyleSheet.create({
  slot: { marginHorizontal: spacing[3], marginBottom: spacing[3] },
  button: { height: 36, flexDirection: 'row', gap: 6, backgroundColor: colors.brandBrown, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: colors.success },
  off: { opacity: 0.45 },
  text: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '700', color: colors.white },
});
