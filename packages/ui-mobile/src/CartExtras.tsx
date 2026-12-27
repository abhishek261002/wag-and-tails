import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, type FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon } from './Icon';
import { Photo } from './Photo';
import { Bone, Bones } from './motion';
import { inr } from './bill';
import type { CartLine } from './cart';

/** "You are saving ₹453 on this cart", shown only when there is a saving. */
export function SavingsBanner({ amount }: { amount: number }) {
  if (amount <= 0) return null;
  return (
    <View style={styles.banner}>
      <Icon name="gift" size={16} color={colors.success} />
      <Text style={styles.bannerText}>You are saving {inr(amount)} on this cart</Text>
    </View>
  );
}

/**
 * Products to suggest under the cart. They are chosen once, when the cart first shows: a card that vanished as it
 * was added would put its neighbour under the customer's finger. `known`: products the app already has, so the
 * suggestions are there from the first moment and nothing is asked for.
 */
export function useCartSuggestions<P extends { id: string; variants?: unknown[] }>(load: () => Promise<P[]>, lines: CartLine[], ready: boolean, known?: P[]): P[] {
  const [products, setProducts] = useState<P[]>(known ?? []);
  const asked = useRef(!!known?.length);
  const loader = useRef(load);
  useEffect(() => {
    if (asked.current) return;
    let alive = true;
    // Suggestions are extra: if they cannot load, the cart shows without them.
    loader.current().then((list) => { if (alive) setProducts(list); }, () => {});
    return () => { alive = false; };
  }, []);

  const chosen = useRef<P[] | null>(null);
  if (!chosen.current && ready && products.length) {
    const inCart = new Set(lines.map((l) => l.productId));
    // The store list only includes sizes that are in stock, so a product without any is sold out.
    chosen.current = products.filter((p) => !inCart.has(p.id) && p.variants?.length !== 0).slice(0, 8);
  }
  return chosen.current ?? [];
}

/**
 * Keeps the suggestions where they are on screen when adding one makes the cart above them grow.
 * Spread `list` onto the FlatList and call `hold` when the suggestions are touched or the cart is about to change.
 * The place is kept until the customer scrolls the page. There is deliberately no time limit: a drawer can stay open
 * for a long while, and on a slow phone the new cart row can take many seconds to appear.
 */
export function useHoldScroll() {
  const ref = useRef<FlatList<any>>(null);
  const offset = useRef(0);
  const height = useRef(0);
  const held = useRef(false);
  const move = () => {
    if (held.current) ref.current?.scrollToOffset({ offset: offset.current, animated: false });
  };
  return {
    hold: () => { held.current = true; },
    list: {
      ref,
      scrollEventThrottle: 16,
      // The customer is scrolling: from here the page is theirs to place.
      onScrollBeginDrag: () => { held.current = false; },
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = e.nativeEvent.contentOffset.y; },
      onContentSizeChange: (_: number, next: number) => {
        const grown = next - height.current;
        height.current = next;
        if (!grown || !held.current) return;
        offset.current = Math.max(0, offset.current + grown);
        // Asked again shortly after: when the page is not yet that long on screen, the first request is ignored.
        move();
        requestAnimationFrame(move);
        setTimeout(move, 350);
      },
    },
  };
}

export interface SuggestedProduct {
  id: string;
  name: string;
  imageUrls?: string[];
}

export function SuggestionStrip<P extends SuggestedProduct>({ products, priceOf, priceColor = colors.brandBrown, onOpen, renderAction, onTouch, loading = false }: {
  products: P[];
  priceOf: (p: P) => number;
  priceColor?: string;
  onOpen: (p: P) => void;
  renderAction: (p: P) => React.ReactNode;
  onTouch?: () => void;
  /** Keeps the strip's place with grey shapes until the products are in. */
  loading?: boolean;
}) {
  if (!products.length && loading) return <StripBones />;
  if (!products.length) return null;
  return (
    <View onTouchStart={onTouch}>
      <Text style={styles.heading} accessibilityRole="header">You may also like</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {products.map((p) => (
          <View key={p.id} style={styles.card}>
            <TouchableOpacity onPress={() => onOpen(p)} activeOpacity={0.7} accessibilityRole="link" accessibilityLabel={`View ${p.name}`}>
              <View style={styles.image}>
                <Photo uri={p.imageUrls?.[0]} style={styles.photo} fallback={<Icon name="bag" size={24} color={colors.textDisabled} />} />
              </View>
              <Text style={styles.name} numberOfLines={2}>{p.name}</Text>
              <Text style={[styles.price, { color: priceColor }]}>{inr(priceOf(p))}</Text>
            </TouchableOpacity>
            {renderAction(p)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const StripBones = () => (
  <Bones what="suggestions">
    <Text style={[styles.heading, styles.clear]}>{' '}</Text>
    <View style={[styles.strip, styles.bones]}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.card}>
          <View style={styles.image} />
          <View style={[styles.name, { gap: 6 }]}><Bone w="90%" h={10} /><Bone w="60%" h={10} /></View>
          <Text style={[styles.price, styles.clear]}>{' '}</Text>
          <Bone w="auto" h={36} r={radii.md} style={{ marginHorizontal: spacing[3], marginBottom: spacing[3] }} />
        </View>
      ))}
    </View>
  </Bones>
);

const styles = StyleSheet.create({
  clear: { color: 'transparent' },
  bones: { flexDirection: 'row', overflow: 'hidden' },
  banner: { flexDirection: 'row', gap: spacing[2], alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successLight, borderRadius: radii.lg, paddingVertical: spacing[3] },
  bannerText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '800', color: colors.success },
  heading: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  strip: { gap: spacing[3] },
  card: { width: 144, backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden' },
  image: { height: 96, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  photo: { width: '100%', height: '100%' },
  name: { fontFamily: 'Inter', fontSize: 12, fontWeight: '600', color: colors.textPrimary, paddingHorizontal: spacing[2], marginTop: spacing[2], height: 34 },
  price: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', paddingHorizontal: spacing[2], marginVertical: 4 },
});
