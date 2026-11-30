import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Clipboard, Keyboard } from 'react-native';
import { Icon, CheckoutCard, inr, offerTitle, offerBlocker, type CouponOffer } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';

interface Props {
  offers: CouponOffer[];
  /** Code applied to the order, if any. */
  applied: string | null;
  /** What the applied code takes off this order. */
  appliedSaving: number;
  /** Code being checked right now. */
  applying: string | null;
  /** True once the shop has priced the order, which is when a code can be applied. */
  ready: boolean;
  /** What to say while there are no prices yet. */
  waiting: string;
  /** Resolves to '' when applied, else why not. */
  onApply: (code: string) => Promise<string>;
  onRemove: () => void;
}

const same = (a: string | null, b: string) => a?.toUpperCase() === b.toUpperCase();

/** The coupons section of checkout: type a code, or pick one of the listed coupons. */
export function StoreCoupons({ offers, applied, appliedSaving, applying, ready, waiting, onApply, onRemove }: Props) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const apply = async (code: string, fromInput = false) => {
    setError(null);
    const message = await onApply(code);
    if (message) setError({ code: code.toUpperCase(), message });
    else if (fromInput) { setTyped(''); Keyboard.dismiss(); }
  };

  const copy = (code: string) => {
    Clipboard.setString(code);
    setCopied(code);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };

  const canType = ready && !applying && typed.trim().length > 0;
  // A code that was typed in and is not on the list (a private one) still shows as applied.
  const privateCode = applied && !offers.some((o) => same(applied, o.code)) ? applied : null;
  // An error for a listed coupon shows on its card; anything else under the box.
  const inputError = error && !offers.some((o) => same(error.code, o.code)) ? error.message : '';

  const appliedRow = (
    <View style={styles.actions}>
      <View style={styles.appliedMark}>
        <Icon name="check" size={14} color={colors.success} />
        <Text style={styles.appliedText}>Applied</Text>
      </View>
      <TouchableOpacity style={styles.outline} onPress={() => { setError(null); onRemove(); }} accessibilityRole="button" accessibilityLabel={`Remove coupon ${applied}`}>
        <Text style={styles.outlineText}>Remove</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <CheckoutCard title="Coupons">
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={typed}
          onChangeText={(v) => { setTyped(v.toUpperCase()); setError(null); }}
          onSubmitEditing={() => { if (canType) apply(typed, true); }}
          placeholder="Enter coupon code"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel="Coupon code"
        />
        <TouchableOpacity style={styles.inputApply} onPress={() => apply(typed, true)} disabled={!canType} accessibilityRole="button" accessibilityLabel="Apply typed coupon" accessibilityState={{ disabled: !canType }}>
          {applying && same(applying, typed.trim()) ? <ActivityIndicator size="small" color={colors.brandBrown} /> : <Text style={[styles.inputApplyText, !canType && styles.faded]}>Apply</Text>}
        </TouchableOpacity>
      </View>
      {!!inputError && <Text style={styles.error} accessibilityLiveRegion="polite">{inputError}</Text>}

      {!!privateCode && (
        <View style={[styles.coupon, styles.couponApplied]}>
          <View style={styles.codeLine}>
            <View style={styles.chip}><Text style={styles.chipText} selectable>{privateCode}</Text></View>
            {appliedSaving > 0 && <Text style={styles.save}>You save {inr(appliedSaving)}</Text>}
          </View>
          {appliedRow}
        </View>
      )}

      {offers.map((o) => {
        const on = same(applied, o.code);
        const blocker = offerBlocker(o);
        const saving = on ? appliedSaving : o.discount;
        const failed = error && same(error.code, o.code) ? error.message : '';
        return (
          <View key={o.code} style={[styles.coupon, !o.eligible && !on && styles.couponLocked, on && styles.couponApplied]}>
            <View style={styles.codeLine}>
              <View style={[styles.chip, !o.eligible && !on && styles.chipLocked]}><Text style={[styles.chipText, !o.eligible && !on && styles.chipTextLocked]} selectable>{o.code}</Text></View>
              {(o.eligible || on) && saving > 0 && <Text style={styles.save}>{on ? 'You save' : 'Save'} {inr(saving)}</Text>}
              {(o.eligible || on) && saving <= 0 && o.freeShipping && <Text style={styles.save}>Free delivery</Text>}
            </View>
            <Text style={styles.title}>{offerTitle(o)}</Text>
            {!!o.description && <Text style={styles.note}>{o.description}</Text>}
            {!!blocker && !on && <Text style={styles.reason}>{blocker}</Text>}
            {!!failed && <Text style={styles.reason} accessibilityLiveRegion="polite">{failed}</Text>}
            {on ? appliedRow : (
              <View style={styles.actions}>
                <TouchableOpacity style={styles.outline} onPress={() => copy(o.code)} accessibilityRole="button" accessibilityLabel={`Copy code ${o.code}`}>
                  <Icon name={copied === o.code ? 'check' : 'copy'} size={13} color={colors.brandBrown} />
                  <Text style={styles.outlineText}>{copied === o.code ? 'Copied' : 'Copy code'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.apply, (!o.eligible || !ready) && styles.applyOff]}
                  onPress={() => apply(o.code)}
                  disabled={!o.eligible || !ready || !!applying}
                  accessibilityRole="button"
                  accessibilityLabel={`Apply coupon ${o.code}`}
                  accessibilityState={{ disabled: !o.eligible || !ready }}
                >
                  {applying === o.code ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={[styles.applyText, (!o.eligible || !ready) && styles.faded]}>Apply</Text>}
                </TouchableOpacity>
              </View>
            )}
          </View>
        );
      })}

      {!offers.length && !privateCode && (
        <Text style={styles.empty}>{ready ? 'No coupons to show right now. If you have a code, type it above.' : waiting}</Text>
      )}
    </CheckoutCard>
  );
}

const F = 'Inter';
const styles = StyleSheet.create({
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.lg },
  input: { flex: 1, minHeight: 46, fontFamily: F, fontSize: 14, paddingHorizontal: spacing[4], paddingVertical: spacing[2], color: colors.textPrimary },
  inputApply: { alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: spacing[4] },
  inputApplyText: { fontFamily: F, fontSize: 13, fontWeight: '800', color: colors.brandBrown },
  faded: { color: colors.textMuted },
  error: { fontFamily: F, fontSize: 12, fontWeight: '600', color: colors.error, marginTop: spacing[2] },
  coupon: { marginTop: spacing[3], borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.marigold, borderRadius: radii.lg, padding: spacing[3], backgroundColor: colors.marigoldBg },
  couponLocked: { borderColor: colors.borderMedium, backgroundColor: colors.canvas },
  couponApplied: { borderStyle: 'solid', borderColor: colors.success, backgroundColor: colors.successLight },
  codeLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[3] },
  chip: { backgroundColor: colors.brandBrown, borderRadius: radii.sm, paddingHorizontal: spacing[2], paddingVertical: 3 },
  chipLocked: { backgroundColor: colors.borderLight },
  chipText: { fontFamily: F, fontSize: 12.5, fontWeight: '800', letterSpacing: 1, color: colors.white },
  chipTextLocked: { color: colors.textMuted },
  save: { fontFamily: F, fontSize: 12.5, fontWeight: '800', color: colors.success },
  title: { fontFamily: F, fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: spacing[2] },
  note: { fontFamily: F, fontSize: 12, color: colors.textMuted, marginTop: 2 },
  reason: { fontFamily: F, fontSize: 12, color: colors.error, marginTop: 2 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing[2], marginTop: spacing[2] },
  outline: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1.5, borderColor: colors.borderMedium, backgroundColor: colors.white, borderRadius: radii.md, paddingHorizontal: spacing[3], height: 36 },
  outlineText: { fontFamily: F, fontSize: 12.5, fontWeight: '800', color: colors.brandBrown },
  apply: { backgroundColor: colors.brandBrown, borderRadius: radii.md, paddingHorizontal: spacing[5], height: 36, minWidth: 84, alignItems: 'center', justifyContent: 'center' },
  applyOff: { backgroundColor: colors.borderLight },
  applyText: { fontFamily: F, fontSize: 13, fontWeight: '800', color: colors.white },
  appliedMark: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  appliedText: { fontFamily: F, fontSize: 13, fontWeight: '800', color: colors.success },
  empty: { fontFamily: F, fontSize: 12, color: colors.textMuted, marginTop: spacing[3] },
});
