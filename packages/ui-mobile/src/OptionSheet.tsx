import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon } from './Icon';
import { Photo, preloadPhotos } from './Photo';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { QuantityStepper } from './QuantityStepper';
import { inr } from './bill';
import { MAX_PER_LINE } from './cart';
import { describeOptions, groupOptions, pickOption, unitPriceOf, customerPrices, type PriceRule, type ProductOption } from './productOptions';

const COUNT_WORD = ['', 'one', 'two', 'three', 'four', 'five', 'six'];

interface Props {
  product: any;
  /** False slides it away. Keep it mounted, so it can. */
  visible?: boolean;
  /** How many of each option are in the cart. */
  quantityOf: (variantId: string) => number;
  onChange: (variantId: string, current: number, next: number) => void;
  onClose: () => void;
  onViewCart: () => void;
  /** Which price is charged. Customers by default; the partner app passes the partner price. */
  prices?: PriceRule;
}

/**
 * The drawer for a product with several sizes, colours or flavours: a big photo of the chosen one, its price, and a row
 * of choices underneath. Sizes are chips with their price; colours and flavours with their own photo are pictures.
 */
export function OptionSheet({ product, quantityOf, onChange, onClose, onViewCart, prices = customerPrices, visible = true }: Props) {
  const { height } = useWindowDimensions();
  const { options } = describeOptions(product, prices);
  const { groups, parts } = groupOptions(options);
  // Opens on what is already in the cart; otherwise on the cheapest in stock, which is the price on the card.
  const first = () => (options.find((o) => quantityOf(o.id) > 0) ?? options.find((o) => o.stockQty > 0) ?? options[0])?.id;
  const [selectedId, setSelectedId] = useState(first);
  const [open, setOpen] = useState(visible);
  if (open !== visible) {
    setOpen(visible);
    if (visible) setSelectedId(first());
  }
  // Every choice's picture is fetched as the drawer opens, so switching between them is instant.
  useEffect(() => { if (visible) preloadPhotos(options.map((o) => o.imageUrl)); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = options.find((o) => o.id === selectedId) ?? options[0];
  if (!selected) return null;

  const price = prices.pay(selected);
  const mrp = prices.was(selected);
  const off = mrp > price ? Math.round((1 - price / mrp) * 100) : 0;
  const unit = unitPriceOf(options, selected, prices);
  const photoOf = (o: ProductOption) => o.imageUrl ?? product.imageUrls?.[0] ?? null;
  const photo = photoOf(selected);
  const quantity = quantityOf(selected.id);

  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="auto">
      <View style={styles.sheet}>
        {/* Scrolls on short phones, so the button underneath is never pushed off the screen. */}
        <ScrollView style={{ maxHeight: height - 210 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.hero, { height: Math.min(250, Math.round(height * 0.28)) }]}>
            <Photo uri={photo} style={styles.fill} fit="contain" tint={colors.white} priority="high" fallback={<Icon name="bag" size={48} color={colors.textDisabled} />} />
            {off > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{off}% off</Text></View>}
            <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={15} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{product.name}</Text>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{inr(price)}</Text>
            {off > 0 && <Text style={styles.mrp}>{inr(mrp)}</Text>}
            {off > 0 && <Text style={styles.off}>{off}% off</Text>}
          </View>
          {unit && (
            <Text style={[styles.unit, unit.best && styles.unitBest]}>
              {inr(unit.price)} per 100 {unit.unit}{unit.best ? ` · the best value of the ${COUNT_WORD[options.length] ?? options.length}` : ''}
            </Text>
          )}

          {groups.map((group, row) => {
            const choices = group.values.map((value) => {
              const target = pickOption(options, parts, selected, row, value, prices)!;
              return {
                value,
                target,
                on: parts(selected)[row] === value,
                out: !options.some((o) => parts(o)[row] === value && o.stockQty > 0),
                inCart: quantityOf(target.id),
              };
            });
            // Pictures help for colours and flavours, but only when each one really has its own.
            const photos = group.label !== 'Size' && choices.every((c) => photoOf(c.target)) && new Set(choices.map((c) => photoOf(c.target))).size === choices.length;
            return (
              <View key={`${group.label}-${row}`}>
                <Text style={styles.label}>{group.label}: <Text style={styles.labelValue}>{parts(selected)[row]}</Text></Text>
                <View style={photos ? styles.swatches : styles.chips}>
                  {choices.map((c) => (
                    <TouchableOpacity
                      key={c.value}
                      style={photos ? [styles.swatchBox, c.out && styles.dim] : [styles.chip, c.on && styles.chipOn, c.out && styles.dim]}
                      onPress={() => setSelectedId(c.target.id)}
                      disabled={c.out}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: c.on, disabled: c.out }}
                      accessibilityLabel={`${group.label} ${c.value}${c.out ? ', out of stock' : `, ${inr(prices.pay(c.target))}`}${c.inCart ? `, ${c.inCart} in cart` : ''}`}
                    >
                      {photos ? (
                        <>
                          <View style={[styles.swatch, c.on && styles.swatchOn]}>
                            <Photo uri={photoOf(c.target)} style={styles.fill} fit="contain" tint={colors.white} />
                          </View>
                          <Text style={[styles.swatchText, c.on && styles.swatchTextOn]} numberOfLines={2}>{c.value}</Text>
                        </>
                      ) : (
                        <>
                          <Text style={[styles.chipTitle, c.on && styles.chipTitleOn]} numberOfLines={1}>{c.value}</Text>
                          <Text style={[styles.chipSub, c.on && styles.chipSubOn]}>{c.out ? 'Out of stock' : inr(prices.pay(c.target))}</Text>
                        </>
                      )}
                      {c.inCart > 0 && <View style={styles.count}><Text style={styles.countText}>{c.inCart}</Text></View>}
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          {quantity > 0 ? (
            <>
              <QuantityStepper
                tone="solid"
                trashAtOne
                quantity={quantity}
                label={selected.name}
                max={Math.min(MAX_PER_LINE, selected.stockQty || MAX_PER_LINE)}
                onChange={(next) => onChange(selected.id, quantity, next)}
                style={styles.stepper}
              />
              <Button onPress={onViewCart} style={styles.grow}>View cart</Button>
            </>
          ) : (
            <Button
              onPress={() => onChange(selected.id, 0, 1)}
              disabled={selected.stockQty <= 0}
              leftIcon={selected.stockQty > 0 ? <Icon name="bag" size={17} color={colors.white} /> : undefined}
              style={styles.grow}
            >
              {selected.stockQty > 0 ? `Add to cart · ${inr(price)}` : 'Out of stock'}
            </Button>
          )}
        </View>
      </View>
    </BottomSheet>
  );
}

const F = 'Inter';
const styles = StyleSheet.create({
  sheet: { paddingHorizontal: spacing[5] },
  fill: { width: '100%', height: '100%' },
  grow: { flex: 1 },
  hero: { borderRadius: radii['2xl'], backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4] },
  badge: { position: 'absolute', left: 12, top: 12, backgroundColor: colors.success, borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 5 },
  badgeText: { fontFamily: F, fontSize: 12, fontWeight: '800', color: colors.white },
  close: { position: 'absolute', right: 10, top: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: F, fontSize: 17, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  price: { fontFamily: F, fontSize: 26, fontWeight: '800', color: colors.textPrimary },
  mrp: { fontFamily: F, fontSize: 15, color: colors.textMuted, textDecorationLine: 'line-through' },
  off: { fontFamily: F, fontSize: 14, fontWeight: '800', color: colors.success },
  unit: { fontFamily: F, fontSize: 12.5, color: colors.textMuted, marginTop: 4 },
  unitBest: { fontWeight: '700', color: colors.success },
  label: { fontFamily: F, fontSize: 13, color: colors.textMuted, marginTop: spacing[4], marginBottom: spacing[2] },
  labelValue: { fontWeight: '800', color: colors.textPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  chip: { flexGrow: 1, flexBasis: '21%', alignItems: 'center', paddingVertical: spacing[3], paddingHorizontal: 4, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  chipOn: { borderColor: colors.brandBrown, backgroundColor: colors.brandBrown },
  chipTitle: { fontFamily: F, fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  chipTitleOn: { color: colors.white },
  chipSub: { fontFamily: F, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  chipSubOn: { color: colors.white, opacity: 0.85 },
  dim: { opacity: 0.4 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  swatchBox: { width: 74, alignItems: 'center' },
  swatch: { width: 66, height: 66, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, overflow: 'hidden', padding: 3 },
  swatchOn: { borderWidth: 2.5, borderColor: colors.brandBrown },
  swatchText: { fontFamily: F, fontSize: 12, color: colors.textMuted, marginTop: 4, textAlign: 'center' },
  swatchTextOn: { fontWeight: '800', color: colors.textPrimary },
  // How many of this choice are already in the cart.
  count: { position: 'absolute', top: 2, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  countText: { fontFamily: F, fontSize: 10, fontWeight: '800', color: colors.white },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[5] },
  stepper: { width: 132, height: 48 },
});
