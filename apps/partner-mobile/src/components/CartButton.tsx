import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Appear, Icon, QuantityStepper, describeOptions, partnerPrices, useProductLines, MAX_PER_LINE } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { cart } from '../store/cart';
import { setCartQuantity, useOptionDrawer } from './OptionDrawer';

interface Props {
  product: any;
  /** Starts the fly-to-cart animation from this button. */
  onFly: (source: View | null, imageUrl?: string | null) => void;
  /** Called just before any quantity changes, from the button or the drawer. */
  onBeforeChange?: () => void;
  /**
   * The store's product cards: a small square + beside the price instead of the full-width "+ Cart" bar. Once the
   * product is in the cart the − quantity + stepper shows as usual, across the full width the card gives it.
   */
  compact?: boolean;
}

/**
 * The button under a product in the store grid. With one size: "+ Cart", then "Added", then − quantity +. With several
 * sizes (or colours, flavours): "Choose size", then − total +. There, + always opens the drawer so the size is chosen
 * on purpose; − takes one off when only one size is in the cart, and opens the drawer when there are several.
 * The drawer belongs to the screen: put an OptionDrawerProvider around it.
 */
export const CartButton = React.memo(function CartButton({ product, onFly, onBeforeChange, compact = false }: Props) {
  const ref = useRef<View>(null);
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const open = useOptionDrawer();

  const mine = useProductLines(cart, product.id);
  const total = mine.reduce((n, l) => n + l.quantity, 0);
  const { options, cheapest, several, noun, soldOut } = describeOptions(product, partnerPrices);
  // In the cart before this button was drawn (scrolled back into view): its stepper is simply there.
  const already = useRef(total > 0);
  if (total === 0) already.current = false;

  const change = (variantId: string | null, current: number, next: number) => {
    if (next > current) onFly(ref.current, product.imageUrls?.[0]);
    onBeforeChange?.();
    setCartQuantity(product, variantId, next);
  };

  const addOnly = () => {
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 900);
    change(cheapest?.id ?? null, 0, 1);
  };

  const openDrawer = () => open(product, onBeforeChange);

  const changeSized = (next: number) => {
    // One size in the cart: − can only mean that one. Anything else needs the partner to say which.
    const only = mine.length === 1 ? mine[0]! : null;
    if (next < total && only) change(only.variantId, only.quantity, only.quantity - 1);
    else openDrawer();
  };

  let content: React.ReactNode;
  if (several && total > 0) {
    content = (
      <QuantityStepper
        tone="solid"
        trashAtOne
        quantity={total}
        label={product.name}
        // + only opens the drawer, which has its own limit for each size.
        max={Number.MAX_SAFE_INTEGER}
        onChange={changeSized}
      />
    );
  } else if (several && compact) {
    content = (
      <TouchableOpacity
        style={[styles.square, soldOut && styles.off]}
        onPress={openDrawer}
        disabled={soldOut}
        accessibilityRole="button"
        accessibilityLabel={soldOut ? `${product.name} is out of stock` : `Choose ${noun} for ${product.name}`}
      >
        <Plus />
      </TouchableOpacity>
    );
  } else if (several) {
    content = (
      <TouchableOpacity
        style={[styles.choose, soldOut && styles.off]}
        onPress={openDrawer}
        disabled={soldOut}
        accessibilityRole="button"
        accessibilityLabel={soldOut ? `${product.name} is out of stock` : `Choose ${noun} for ${product.name}`}
      >
        <Text style={styles.chooseText}>{soldOut ? 'Out of stock' : `Choose ${noun}`}</Text>
      </TouchableOpacity>
    );
  } else if (added && total > 0 && compact) {
    content = (
      <View style={[styles.square, styles.done]} accessibilityLiveRegion="polite" accessibilityLabel="Added">
        <Icon name="check" size={18} color={colors.white} />
      </View>
    );
  } else if (added && total > 0) {
    content = (
      <View style={[styles.button, styles.done]} accessibilityLiveRegion="polite">
        <Icon name="check" size={16} color={colors.white} />
        <Text style={styles.text}>Added</Text>
      </View>
    );
  } else if (mine.length === 1) {
    const line = mine[0]!;
    const stock = options.find((v) => v.id === line.variantId)?.stockQty;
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
  } else if (compact) {
    content = (
      <TouchableOpacity
        style={[styles.square, soldOut && styles.off]}
        onPress={addOnly}
        disabled={soldOut}
        accessibilityRole="button"
        accessibilityLabel={soldOut ? `${product.name} is out of stock` : `Add ${product.name} to cart`}
      >
        <Plus />
      </TouchableOpacity>
    );
  } else {
    content = (
      <TouchableOpacity
        style={[styles.button, soldOut && styles.off]}
        onPress={addOnly}
        disabled={soldOut}
        accessibilityRole="button"
        accessibilityLabel={soldOut ? `${product.name} is out of stock` : `Add ${product.name} to cart`}
      >
        <Text style={styles.text}>{soldOut ? 'Out of stock' : '+ Cart'}</Text>
      </TouchableOpacity>
    );
  }

  // The stepper appears over the square it grows out of, so the corner is never empty in between.
  if (compact && mine.length > 0 && (several || !added)) {
    content = (
      <>
        <View style={styles.square} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
        {already.current
          ? <View style={StyleSheet.absoluteFill}>{content}</View>
          : <Appear rise={0} style={StyleSheet.absoluteFill}>{content}</Appear>}
      </>
    );
  }

  return <View ref={ref} collapsable={false} style={compact ? styles.slotCompact : styles.slot} pointerEvents="box-none">{content}</View>;
});

/** The + drawn with two plain bars: an SVG icon in every card of a long list slows the scrolling down. */
const Plus = () => (
  <View style={styles.plus}>
    <View style={styles.barAcross} />
    <View style={styles.barDown} />
  </View>
);

const styles = StyleSheet.create({
  // marginTop auto keeps the buttons of two cards in a row level, whatever the length of their names.
  slot: { marginHorizontal: spacing[3], marginBottom: spacing[3], marginTop: 'auto' },
  button: { height: 36, flexDirection: 'row', gap: 6, backgroundColor: colors.brandBrown, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  choose: { height: 36, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  chooseText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '800', color: colors.brandBrown },
  done: { backgroundColor: colors.success },
  square: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 18, height: 18 },
  barAcross: { position: 'absolute', left: 3, top: 8.3, width: 12, height: 1.4, borderRadius: 1, backgroundColor: colors.white },
  barDown: { position: 'absolute', left: 8.3, top: 3, width: 1.4, height: 12, borderRadius: 1, backgroundColor: colors.white },
  slotCompact: { flex: 1, alignItems: 'flex-end' },
  off: { opacity: 0.45 },
  text: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '700', color: colors.white },
});
