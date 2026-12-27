import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon, type IconName } from './Icon';
import { Photo } from './Photo';
import { Bone } from './motion';
import { Button } from './Button';
import { BottomSheet } from './BottomSheet';
import { inr, mrpOf, type Bill } from './bill';
import type { CartLine } from './cart';
import type { CheckoutAddress } from './useCheckout';

/** A white section of the checkout page, with an optional title and a link on the right. */
export function CheckoutCard({ title, action, onAction, children, style }: { title?: string; action?: string; onAction?: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, style]}>
      {!!title && (
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle} accessibilityRole="header">{title}</Text>
          {!!action && (
            <TouchableOpacity onPress={onAction} hitSlop={{ top: 10, bottom: 10, left: 12, right: 8 }} accessibilityRole="button">
              <Text style={styles.link}>{action}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

const Bubble = ({ name }: { name: IconName }) => (
  <View style={styles.bubble}><Icon name={name} size={18} color={colors.brandBrown} /></View>
);

const Radio = ({ on }: { on: boolean }) => (
  <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
);

const fullAddress = (a: CheckoutAddress) => `${[a.line1, a.line2, a.city].filter(Boolean).join(', ')} ${a.pincode}`;

// ───────── address ─────────

export function AddressCard({ address, loading, failed, onPress, onRetry, prefix = 'Deliver to', emptyTitle = 'Select a delivery address' }: { address: CheckoutAddress | null; loading: boolean; failed: boolean; onPress: () => void; onRetry: () => void; prefix?: string; emptyTitle?: string }) {
  const title = address ? `${prefix} ${address.label}` : failed ? 'Could not load your addresses' : loading ? 'Loading your addresses…' : emptyTitle;
  const detail = address ? fullAddress(address) : failed ? 'Check your connection and try again' : loading ? ' ' : 'Choose a saved one or add a new one';
  const button = address ? 'Change' : failed ? 'Retry' : 'Select';
  return (
    <TouchableOpacity style={styles.card} onPress={failed && !address ? onRetry : onPress} disabled={loading && !address} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${title}. ${detail}. ${button}`}>
      <View style={styles.row}>
        <Bubble name="pin" />
        <View style={styles.grow}>
          <Text style={styles.strong}>{title}</Text>
          {/* Its line is kept while loading, so the card does not grow when the address arrives. */}
          {!!detail && <Text style={styles.muted} numberOfLines={2}>{detail}</Text>}
        </View>
        {loading && !address ? <ActivityIndicator color={colors.brandBrown} /> : <View style={styles.pill}><Text style={styles.pillText}>{button}</Text></View>}
      </View>
    </TouchableOpacity>
  );
}

/** The drawer from the bottom: pick a saved address, or add a new one on the map. */
export function AddressSheet({ visible, addresses, selectedId, onDismiss, onSelect, onAddNew, chooseTitle = 'Choose delivery address', addTitle = 'Add a delivery address', confirmLabel = 'Deliver here' }: { visible: boolean; addresses: CheckoutAddress[]; selectedId: string | null; onDismiss: () => void; onSelect: (id: string) => void; onAddNew: () => void; chooseTitle?: string; addTitle?: string; confirmLabel?: string }) {
  const [picked, setPicked] = useState(selectedId);
  useEffect(() => { if (visible) setPicked(selectedId); }, [visible, selectedId]);

  return (
    <BottomSheet visible={visible} onDismiss={onDismiss} snapPoints="70%">
      <View style={styles.sheetBody}>
        <Text style={styles.sheetTitle} accessibilityRole="header">{addresses.length ? chooseTitle : addTitle}</Text>
        <ScrollView style={styles.grow} contentContainerStyle={styles.sheetList} showsVerticalScrollIndicator={false}>
          {addresses.map((a) => {
            const on = a.id === picked;
            return (
              <TouchableOpacity key={a.id} style={[styles.option, on && styles.optionOn]} onPress={() => setPicked(a.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Radio on={on} />
                <View style={styles.grow}>
                  <Text style={styles.strong}>{a.label}</Text>
                  <Text style={styles.muted}>{fullAddress(a)}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity style={styles.addNew} onPress={onAddNew} accessibilityRole="button">
            <Bubble name="plus" />
            <View style={styles.grow}>
              <Text style={styles.strong}>Add new address</Text>
              <Text style={styles.muted}>Drop a pin on the map</Text>
            </View>
            <Icon name="chev" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </ScrollView>
        {addresses.length > 0 && (
          <Button fullWidth disabled={!picked} onPress={() => { if (picked) onSelect(picked); }}>{confirmLabel}</Button>
        )}
      </View>
    </BottomSheet>
  );
}

// ───────── order summary ─────────

export function OrderSummaryCard({ lines, count, onEdit, onOpen }: { lines: CartLine[]; count: number; onEdit: () => void; onOpen: (line: CartLine) => void }) {
  return (
    <CheckoutCard title={`Order summary (${count} ${count === 1 ? 'item' : 'items'})`} action="Edit cart" onAction={onEdit}>
      {lines.map((l, i) => (
        <TouchableOpacity key={`${l.productId}|${l.variantId ?? ''}`} style={[styles.item, i > 0 && styles.itemLine]} onPress={() => onOpen(l)} activeOpacity={0.7} accessibilityRole="link" accessibilityLabel={`${l.productName}, quantity ${l.quantity}, ${inr(l.unitPrice * l.quantity)}`}>
          <View style={styles.thumb}>
            <Photo uri={l.imageUrl} style={styles.thumbImage} fallback={<Icon name="bag" size={22} color={colors.textDisabled} />} />
          </View>
          <View style={styles.grow}>
            <Text style={styles.itemName} numberOfLines={2}>{l.productName || 'Product'}</Text>
            <Text style={styles.muted}>{[l.variantName && l.variantName !== 'Standard' ? l.variantName : null, `Qty ${l.quantity}`].filter(Boolean).join('  ·  ')}</Text>
          </View>
          <View style={styles.amounts}>
            <Text style={styles.itemPrice}>{inr(l.unitPrice * l.quantity)}</Text>
            {mrpOf(l) > l.unitPrice && <Text style={styles.strike} accessibilityLabel={`MRP ${inr(mrpOf(l) * l.quantity)}`}>{inr(mrpOf(l) * l.quantity)}</Text>}
          </View>
        </TouchableOpacity>
      ))}
    </CheckoutCard>
  );
}

// ───────── payment ─────────

export type PaymentChoice = 'upi' | 'card' | 'cod';

const METHODS: { id: PaymentChoice; icon: IconName; title: string; detail: string }[] = [
  { id: 'upi', icon: 'phone', title: 'UPI', detail: 'Google Pay, PhonePe, Paytm or any UPI app' },
  { id: 'card', icon: 'card', title: 'Credit or debit card', detail: 'Visa, Mastercard or RuPay' },
  { id: 'cod', icon: 'wallet', title: 'Cash on delivery', detail: 'Pay when your order arrives' },
];

export function PaymentMethodCard({ value, onChange, codAvailable }: { value: PaymentChoice; onChange: (next: PaymentChoice) => void; codAvailable: boolean }) {
  return (
    <CheckoutCard title="Payment method">
      <View style={styles.stack}>
        {METHODS.filter((m) => m.id !== 'cod' || codAvailable).map((m) => {
          const on = m.id === value;
          return (
            <TouchableOpacity key={m.id} style={[styles.option, on && styles.optionOn]} onPress={() => onChange(m.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Bubble name={m.icon} />
              <View style={styles.grow}>
                <Text style={styles.strong}>{m.title}</Text>
                <Text style={styles.muted}>{m.detail}</Text>
              </View>
              <Radio on={on} />
            </TouchableOpacity>
          );
        })}
      </View>
    </CheckoutCard>
  );
}

// ───────── bill ─────────

const BillRow = ({ label, value, good }: { label: string; value: string; good?: boolean }) => (
  <View style={styles.billRow}>
    <Text style={styles.billLabel}>{label}</Text>
    <Text style={[styles.billValue, good && styles.good]}>{value}</Text>
  </View>
);

export function BillCard({ bill, waiting, error, onRetry }: { bill: Bill | null; waiting: string; error: string; onRetry: () => void }) {
  return (
    <CheckoutCard title="Bill details">
      {bill ? (
        <>
          <BillRow label={bill.mrpDiscount > 0 ? 'Item total (MRP)' : 'Item total'} value={inr(bill.itemTotal)} />
          {bill.mrpDiscount > 0 && <BillRow label="Discount on MRP" value={`− ${inr(bill.mrpDiscount)}`} good />}
          {bill.couponDiscount > 0 && <BillRow label="Coupon discount" value={`− ${inr(bill.couponDiscount)}`} good />}
          <BillRow label="Delivery" value={bill.delivery === 0 ? 'FREE' : inr(bill.delivery)} good={bill.delivery === 0} />
          {bill.tax > 0 && <BillRow label="Taxes" value={inr(bill.tax)} />}
          <View style={styles.rule} />
          <View style={styles.billRow}>
            <Text style={styles.toPay}>To pay</Text>
            <Text style={styles.toPay}>{inr(bill.toPay)}</Text>
          </View>
          {bill.saved > 0 && <View style={styles.saving}><Text style={styles.savingText}>You save {inr(bill.saved)} on this order</Text></View>}
        </>
      ) : error ? (
        <TouchableOpacity onPress={onRetry} accessibilityRole="button">
          <Text style={styles.error}>{error}</Text>
          <Text style={[styles.link, { marginTop: spacing[2] }]}>Try again</Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.muted}>{waiting}</Text>
      )}
    </CheckoutCard>
  );
}

// ───────── footer ─────────

/** The bar under the page. The screen leaves out its bottom safe area, so the bar's white reaches the screen's edge. */
export function CheckoutFooter({ total, error, onViewBill, label, onPress, loading, disabled, working = false }: { total: number | null; error: string; onViewBill: () => void; label: string; onPress: () => void; loading: boolean; disabled: boolean; /** The first total is being worked out: a grey shape holds its place. */ working?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: spacing[3] + bottom }]}>
      {!!error && <Text style={[styles.error, { marginBottom: spacing[2] }]} numberOfLines={3}>{error}</Text>}
      <View style={styles.row}>
        <TouchableOpacity style={styles.footerTotalBox} onPress={onViewBill} accessibilityRole="button" accessibilityLabel={total === null ? 'View bill' : `Total ${inr(total)}. View bill`}>
          <View>
            <Text style={styles.footerTotal}>{total === null ? (working ? ' ' : '—') : inr(total)}</Text>
            {total === null && working && <Bone w={70} h={16} style={styles.footerBone} />}
          </View>
          <Text style={styles.link}>View bill</Text>
        </TouchableOpacity>
        <Button onPress={onPress} loading={loading} disabled={disabled} style={styles.grow}>{label}</Button>
      </View>
    </View>
  );
}

const F = 'Inter';
const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4] },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[3], gap: spacing[3] },
  cardTitle: { flexShrink: 1, fontFamily: F, fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  link: { fontFamily: F, fontSize: 12.5, fontWeight: '800', color: colors.marigoldDark },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  grow: { flex: 1, minWidth: 0 },
  stack: { gap: spacing[2] },
  bubble: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  strong: { fontFamily: F, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  muted: { fontFamily: F, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  pill: { borderWidth: 1.5, borderColor: colors.borderMedium, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 6 },
  pillText: { fontFamily: F, fontSize: 12, fontWeight: '800', color: colors.brandBrown },
  sheetBody: { flex: 1, paddingHorizontal: spacing[5], gap: spacing[3] },
  sheetTitle: { fontFamily: F, fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  sheetList: { gap: spacing[3], paddingBottom: spacing[2] },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.lg, padding: spacing[3], backgroundColor: colors.white },
  optionOn: { borderColor: colors.brandBrown, backgroundColor: colors.canvas },
  addNew: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.marigold, borderRadius: radii.lg, padding: spacing[3] },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  item: { flexDirection: 'row', gap: spacing[3], paddingVertical: spacing[3], alignItems: 'flex-start' },
  itemLine: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  thumb: { width: 52, height: 52, borderRadius: radii.md, backgroundColor: colors.biscuitLight, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbImage: { width: '100%', height: '100%' },
  itemName: { fontFamily: F, fontSize: 13.5, fontWeight: '600', color: colors.textPrimary, lineHeight: 18 },
  amounts: { alignItems: 'flex-end', minWidth: 62 },
  itemPrice: { fontFamily: F, fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  strike: { fontFamily: F, fontSize: 11, color: colors.textMuted, textDecorationLine: 'line-through', marginTop: 2 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: spacing[3] },
  billLabel: { fontFamily: F, fontSize: 13.5, color: colors.textSecondary },
  billValue: { fontFamily: F, fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  good: { color: colors.success },
  rule: { height: 1, backgroundColor: colors.borderLight, marginVertical: spacing[3] },
  toPay: { fontFamily: F, fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  saving: { backgroundColor: colors.successLight, borderRadius: radii.md, paddingVertical: spacing[2], alignItems: 'center', marginTop: spacing[3] },
  savingText: { fontFamily: F, fontSize: 12.5, fontWeight: '800', color: colors.success },
  error: { fontFamily: F, fontSize: 12.5, fontWeight: '600', color: colors.error },
  footer: { paddingHorizontal: spacing[5], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white },
  footerBone: { position: 'absolute', left: 0, top: 4 },
  footerTotalBox: { minWidth: 96 },
  footerTotal: { fontFamily: F, fontSize: 19, fontWeight: '800', color: colors.textPrimary },
});
