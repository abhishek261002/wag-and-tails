import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Icon, QuantityStepper, OptionSheet, describeOptions, partnerPrices, useProductLines, cartErrorMessage, MAX_PER_LINE } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { cart } from '../store/cart';
import { useAddedNotice, type AddedItem } from '../store/addedNotice';

/** Lets the rest of a product card open the drawer of sizes. */
export interface CartButtonControls {
  openDrawer: () => void;
}

interface Props {
  product: any;
  /** Starts the fly-to-cart animation from this button. */
  onFly: (source: View | null, imageUrl?: string | null) => void;
  controls?: React.Ref<CartButtonControls>;
  /** Called just before any quantity changes, from the button or the drawer. */
  onBeforeChange?: () => void;
  /**
   * The store's product cards: a small square + beside the price instead of the full-width "+ Cart" bar. Once the
   * product is in the cart the − quantity + stepper shows as usual (the card gives it the full width).
   */
  compact?: boolean;
}

/**
 * The button under a product in the store grid. With one size: "+ Cart", then "Added", then − quantity +. With several
 * sizes (or colours, flavours): "Choose size", then − total +. There, + always opens the drawer so the size is chosen
 * on purpose; − takes one off when only one size is in the cart, and opens the drawer when there are several.
 */
export function CartButton({ product, onFly, controls, onBeforeChange, compact = false }: Props) {
  const ref = useRef<View>(null);
  const [added, setAdded] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Added from the open drawer: the "Added to cart" bar would be hidden behind it, so it is shown after it closes.
  const addedInDrawer = useRef<AddedItem | null>(null);
  const pathname = usePathname();
  const showAdded = useAddedNotice((s) => s.show);
  const hideAdded = useAddedNotice((s) => s.hide);

  const mine = useProductLines(cart, product.id);
  const total = mine.reduce((n, l) => n + l.quantity, 0);
  const { options, cheapest, several, noun, soldOut } = describeOptions(product, partnerPrices);

  /** Saves the new quantity and returns what the "Added to cart" bar would say about it. A partner is charged the partner price of the size. */
  const setQuantity = (variantId: string | null, next: number): AddedItem => {
    const variant = options.find((v) => v.id === variantId);
    const item = {
      productId: product.id,
      productName: product.name,
      variantName: variant?.name ?? null,
      imageUrl: variant?.imageUrl ?? product.imageUrls?.[0] ?? null,
    };
    onBeforeChange?.();
    cart.setQuantity(product.id, variantId, next, {
      productName: item.productName,
      variantName: item.variantName,
      imageUrl: item.imageUrl,
      unitPrice: Number(variant?.tradePrice ?? product.tradePrice),
      mrp: Number(variant?.mrp ?? product.mrp),
    }).catch((err) => { hideAdded(); Alert.alert('Cart not updated', cartErrorMessage(err)); });
    return item;
  };

  const change = (variantId: string | null, current: number, next: number) => {
    if (next > current) onFly(ref.current, product.imageUrls?.[0]);
    const item = setQuantity(variantId, next);
    if (next > current) showAdded(item);
    else hideAdded();
  };

  const addOnly = () => {
    setAdded(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 900);
    change(cheapest?.id ?? null, 0, 1);
  };

  const openDrawer = () => { addedInDrawer.current = null; hideAdded(); setChoosing(true); };
  useImperativeHandle(controls, () => ({ openDrawer }));
  const closeDrawer = () => {
    setChoosing(false);
    if (addedInDrawer.current) showAdded(addedInDrawer.current);
  };
  const viewCart = () => {
    setChoosing(false);
    // The cart page also shows this button (its suggestions): from there, closing the drawer is enough.
    if (pathname !== '/store/cart') router.push('/store/cart' as any);
  };

  const changeSized = (next: number) => {
    // One size in the cart: − can only mean that one. Anything else needs the customer to say which.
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
        <Icon name="plus" size={18} color={colors.white} />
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
        <Icon name="plus" size={18} color={colors.white} />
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

  return (
    <View ref={ref} collapsable={false} style={compact && total === 0 ? undefined : compact ? styles.slotCompact : styles.slot}>
      {content}
      {choosing && (
        // The button sits inside the product card, which is itself pressable. This claims touches on blank parts of
        // the drawer so they do not reach the card and open the product behind it.
        <View onStartShouldSetResponder={() => true}>
          <OptionSheet
            product={product}
            quantityOf={(variantId) => mine.find((l) => l.variantId === variantId)?.quantity ?? 0}
            onChange={(variantId, current, next) => {
              const item = setQuantity(variantId, next);
              addedInDrawer.current = next > current ? item : null;
            }}
            onClose={closeDrawer}
            onViewCart={viewCart}
            prices={partnerPrices}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // marginTop auto keeps the buttons of two cards in a row level, whatever the length of their names.
  slot: { marginHorizontal: spacing[3], marginBottom: spacing[3], marginTop: 'auto' },
  button: { height: 36, flexDirection: 'row', gap: 6, backgroundColor: colors.brandBrown, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  choose: { height: 36, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  chooseText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '800', color: colors.brandBrown },
  done: { backgroundColor: colors.success },
  square: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  slotCompact: { marginTop: spacing[2] },
  off: { opacity: 0.45 },
  text: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '700', color: colors.white },
});
