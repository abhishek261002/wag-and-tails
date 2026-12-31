import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Switch, KeyboardAvoidingView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { Bones, Bone, Button, Input, Icon, type IconName, inr, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../../src/lib/api';
import { useBookingStore } from '../../../src/store/booking.store';
import { format } from 'date-fns';
import { PartnerChoice } from '../../../src/components/PartnerChoice';
import { AvailableCoupons } from '../../../src/components/AvailableCoupons';
import { goBack, goHome, dismissFlow } from '../../../src/lib/nav';
import { useBookingConfig, errorCode, errorMessage } from '../../../src/lib/website';
import type { WebsiteQuote } from '@wag/api-client';
import { PolicySheet } from '../../../src/components/CancelSheet';
import { useOwedFees } from '../../../src/lib/owedFees';
import { payForBooking, heldUntil, isUncertain } from '../../../src/lib/payAgain';
import { useHoldPage } from '../../../src/hooks/useHoldPage';
import { PaymentFailedSheet } from '../../../src/components/PaymentFailedSheet';
import { fetchQuote, forgetQuote, quoteInput, recentQuote } from '../../../src/lib/groomingSteps';

const PAYMENT_OPTIONS: { label: string; hint: string; value: 'upi' | 'cash_after_service'; icon: IconName }[] = [
  { label: 'Pay after service', hint: 'Pay your partner directly once the service is done', value: 'cash_after_service', icon: 'bag' },
  { label: 'Pay online', hint: 'Pay now by UPI or card', value: 'upi', icon: 'card' },
];

export default function ReviewGroomingBookingScreen() {
  const { groomingDraft, updateGroomingDraft, resetGroomingDraft } = useBookingStore();
  const [couponCode, setCouponCode] = useState(groomingDraft.couponCode ?? '');
  const [couponApplied, setCouponApplied] = useState(groomingDraft.discount > 0);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [loading, setLoading] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  // A booking that was saved but whose payment failed or was closed.
  const [unpaid, setUnpaid] = useState<{ id: string; createdAt: string; amount: number } | null>(null);
  const [paying, setPaying] = useState(false);
  useHoldPage(loading || paying);
  const [payError, setPayError] = useState<string | null>(null);
  // Paid, but not confirmed by the server yet: nothing may offer to pay a second time.
  const [checking, setChecking] = useState(false);
  // After repeated late cancellations only online payment is offered.
  const owedFees = useOwedFees();
  const payOptions = owedFees.mustPayOnline ? PAYMENT_OPTIONS.filter((o) => o.value === 'upi') : PAYMENT_OPTIONS;
  useEffect(() => {
    if (owedFees.mustPayOnline && groomingDraft.paymentMethod === 'cash_after_service') updateGroomingDraft({ paymentMethod: 'upi' });
  }, [owedFees.mustPayOnline, groomingDraft.paymentMethod, updateGroomingDraft]);

  const pkg = groomingDraft.package;
  const addOns = groomingDraft.addOns;
  const cfg = useBookingConfig();
  // Website connected: the website prices the booking (city price, coupon, points), exactly as on wagandtails.in.
  const website = !!cfg?.connected;
  // Asked for while the note was being written, so the page usually opens with its total.
  const [quote, setQuote] = useState<WebsiteQuote | null>(() => (groomingDraft.packageId && groomingDraft.addressId ? recentQuote(quoteInput(groomingDraft, groomingDraft.couponCode, groomingDraft.usePoints)) : null));
  const first = useRef(!!quote);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const rules = cfg?.rewards;

  // Charges from earlier cancellations sit inside the website's subtotal and total; show them on their own lines.
  const feeLines = website && quote ? (quote.fees?.lines ?? []) : [];
  const feesTotal = feeLines.reduce((s, l) => s + l.price, 0);
  const subtotal = website && quote ? quote.subtotal - feesTotal : (Number(pkg?.price ?? 0)) + addOns.reduce((s, a) => s + Number(a.price), 0);
  const discount = website ? (quote?.discount ?? 0) : groomingDraft.discount;
  // What the customer will pay when the website is not connected. A chosen partner's discount stacks with the coupon;
  // with "Find anyone" it depends on who accepts, and the server recomputes it at claim. With the website connected the
  // website prices the booking, including the chosen partner's discount (see the price rows below).
  const partnerPct = !website && groomingDraft.assignmentMode === 'specific' ? groomingDraft.requestedPartnerDiscountPct : null;
  const partnerDiscount = partnerPct ? Math.round((subtotal * partnerPct) / 100) : 0;
  const effectiveDiscount = Math.min(subtotal, discount + partnerDiscount);
  const total = website ? (quote?.total ?? 0) : subtotal - effectiveDiscount;

  const turn = useRef(0);
  const refreshQuote = async (code: string | null, usePoints: boolean) => {
    if (!groomingDraft.packageId || !groomingDraft.addressId) return null;
    // Only the newest price may be shown: a slow answer for the last partner must not replace this one's.
    const mine = ++turn.current;
    setQuoting(true);
    try {
      const q = await fetchQuote(quoteInput(groomingDraft, code, usePoints));
      if (mine === turn.current) { setQuote(q); setQuoteError(null); }
      return q;
    } catch (err: any) {
      if (mine === turn.current) setQuoteError(errorMessage(err, 'Could not get the price'));
      throw err;
    } finally {
      if (mine === turn.current) setQuoting(false);
    }
  };

  // The price is asked for again when the customer picks a different partner, since their discount differs.
  useEffect(() => {
    if (!website) return;
    if (first.current) { first.current = false; return; }
    refreshQuote(groomingDraft.couponCode, groomingDraft.usePoints).catch(() => {});
  }, [website, groomingDraft.assignmentMode, groomingDraft.requestedPartnerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyCoupon = async (override?: string) => {
    const code = (override ?? couponCode).trim();
    if (!code) return;
    setCouponCode(code);
    setApplyingCoupon(true);
    try {
      if (website) {
        const q = await refreshQuote(code, groomingDraft.usePoints);
        if (!q || !q.discount) throw new Error('This coupon does not apply to this booking');
        updateGroomingDraft({ couponCode: code, discount: q.discount });
      } else {
        const res = await wagApi.bookings.applyCoupon(code, 'grooming', subtotal, groomingDraft.packageId);
        updateGroomingDraft({ couponCode: code, discount: res.discount });
      }
      setCouponApplied(true);
    } catch (err: any) {
      if (website) refreshQuote(null, groomingDraft.usePoints).catch(() => {});
      updateGroomingDraft({ couponCode: null, discount: 0 });
      Alert.alert('Invalid Coupon', errorMessage(err, 'Coupon not valid'));
    } finally {
      setApplyingCoupon(false);
    }
  };

  // Taken off everywhere at once: the box, the booking and the website's price.
  const dropCoupon = () => {
    setCouponCode('');
    setCouponApplied(false);
    updateGroomingDraft({ couponCode: null, discount: 0 });
    if (website) refreshQuote(null, groomingDraft.usePoints).catch(() => {});
  };

  const togglePoints = (on: boolean) => {
    updateGroomingDraft({ usePoints: on });
    refreshQuote(groomingDraft.couponCode, on).catch(() => {});
  };

  // "Pay now" on the failed-payment sheet: pay the booking that is already saved.
  const payAgain = async () => {
    if (!unpaid) return;
    setPaying(true);
    setPayError(null);
    try {
      await payForBooking(unpaid.id, `${pkg?.name ?? 'Grooming'} for ${groomingDraft.pet?.name ?? 'your pet'}`);
      const id = unpaid.id;
      setUnpaid(null);
      resetGroomingDraft();
      dismissFlow();
      router.push({ pathname: '/booking/confirmed', params: { id } });
    } catch (err: any) {
      setChecking(isUncertain(err));
      setPayError(isUncertain(err) ? 'Not confirmed yet. Please try again in a moment.' : errorMessage(err, 'The payment did not go through. Please try again.'));
    } finally {
      setPaying(false);
    }
  };

  // "Not now": leave the saved booking where it is and open it, where "Pay to keep your slot" waits.
  const payLater = () => {
    const id = unpaid?.id;
    setUnpaid(null);
    resetGroomingDraft();
    dismissFlow();
    if (id) router.push({ pathname: '/booking/[id]', params: { id } } as any);
  };

  const handleConfirm = async () => {
    if (!groomingDraft.petId || !groomingDraft.packageId || !groomingDraft.scheduledAt || !groomingDraft.addressId) {
      Alert.alert('Missing info', 'Please complete all booking steps');
      return;
    }

    // "Find Instantly" has no partner to wait on: show a short loader, then return home while the search continues.
    const findInstantly = groomingDraft.assignmentMode !== 'specific';
    const startedAt = Date.now();
    setLoading(true);
    // Set once the booking exists, so a failed payment is retried on this booking and not a new one.
    let saved: { id: string; createdAt?: string } | null = null;
    try {
      const booking = await wagApi.bookings.createGroomingBooking({
        petId: groomingDraft.petId,
        packageId: groomingDraft.packageId,
        addOnIds: groomingDraft.addOnIds,
        scheduledAt: groomingDraft.scheduledAt,
        addressId: groomingDraft.addressId,
        notes: groomingDraft.notes || undefined,
        couponCode: groomingDraft.couponCode || undefined,
        paymentMethod: groomingDraft.paymentMethod,
        channel: 'app',
        assignmentMode: groomingDraft.assignmentMode,
        requestedPartnerId: groomingDraft.requestedPartnerId ?? undefined,
        ...(website ? { usePoints: groomingDraft.usePoints, expectTotal: quote?.total, cityId: groomingDraft.cityId ?? undefined } : {}),
      });
      saved = booking as any;
      // Confirming payment is what moves the booking to needs_partner and
      // triggers the nearby-partner dispatch — without this it would sit at
      // pending_payment forever and no partner would ever see it. The mock
      // payment provider always succeeds, including for "cash after
      // service", since a partner still needs to be dispatched regardless
      // of when money actually changes hands.
      if (groomingDraft.paymentMethod === 'cash_after_service') {
        // Nothing is charged now; the customer pays the partner directly after the service.
        await wagApi.payments.payAfterService(booking.id);
      } else {
        await payForBooking(booking.id, `${pkg?.name ?? 'Grooming'} for ${groomingDraft.pet?.name ?? 'your pet'}`);
      }
      if (findInstantly) {
        const remaining = 1600 - (Date.now() - startedAt);
        if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
      }
      resetGroomingDraft();
      forgetQuote();
      if (findInstantly) goHome();
      else { dismissFlow(); router.push({ pathname: '/booking/confirmed', params: { id: booking.id } }); }
    } catch (err: any) {
      const data = err?.response?.data;
      if (saved && groomingDraft.paymentMethod !== 'cash_after_service') {
        // The booking is saved but the payment failed or was closed: offer to pay it, not to book again.
        setUnpaid({ id: saved.id, createdAt: saved.createdAt ?? new Date().toISOString(), amount: Number((saved as any).total ?? total) });
        setPayError(null);
        setChecking(isUncertain(err));
        return;
      }
      if (errorCode(err) === 'SLOT_TAKEN') {
        Alert.alert('That time was just booked', 'Someone booked that time a moment ago. Please pick another time.', [
          { text: 'Pick a time', onPress: () => router.dismissTo('/booking/grooming/select-date-time') },
        ]);
      } else if (errorCode(err) === 'PRICE_CHANGED') {
        await refreshQuote(groomingDraft.couponCode, groomingDraft.usePoints).catch(() => {});
        Alert.alert('Price updated', `${data.message} Please check the new total and confirm again.`);
      } else if (data?.code === 'PARTNER_NOT_AVAILABLE') {
        // The chosen partner can no longer take it; fall back so the customer can pick again.
        updateGroomingDraft({ assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        Alert.alert('Partner unavailable', `${data.message}. Please choose another partner or let anyone accept.`);
      } else {
        Alert.alert('Booking Failed', data?.message ?? err?.message ?? 'Please try again');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()}>
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Review Booking</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Pet & Package summary */}
        <Section title="Summary">
          <Row label="Pet" value={groomingDraft.pet?.name ?? '—'} />
          <Row label="Package" value={pkg?.name ?? '—'} />
          {addOns.map((a) => <Row key={a.id} label={a.name} value={`${inr(a.price)}`} />)}
          {groomingDraft.scheduledAt && (
            <Row label="Date & Time" value={format(new Date(groomingDraft.scheduledAt), 'EEE, d MMM · h:mm a')} />
          )}
          <Row label="Address" value={groomingDraft.addressLine ?? '—'} />
          {groomingDraft.notes ? <Row label="Note" value={groomingDraft.notes} /> : null}
        </Section>

        {/* Who does it */}
        <Section title="Who should groom?">
          <PartnerChoice
            type="grooming"
            petId={groomingDraft.petId}
            addressId={groomingDraft.addressId}
            cityId={groomingDraft.cityId}
            at={groomingDraft.scheduledAt}
            packageId={groomingDraft.packageId}
            value={{
              assignmentMode: groomingDraft.assignmentMode,
              requestedPartnerId: groomingDraft.requestedPartnerId,
              requestedPartnerName: groomingDraft.requestedPartnerName,
              requestedPartnerDiscountPct: groomingDraft.requestedPartnerDiscountPct,
            }}
            anyHint={website ? 'The first available groomer near you accepts. If they cannot make it later, we send your booking straight to the other groomers and tell you.' : 'If the partner who accepts offers a discount, it is applied automatically.'}
            onChange={(v) => updateGroomingDraft(v)}
          />
        </Section>

        {/* Coupon */}
        <Section title="Coupon">
          <View style={styles.couponRow}>
            <Input
              value={couponCode}
              onChangeText={(v) => { if (groomingDraft.couponCode) dropCoupon(); setCouponCode(v.toUpperCase()); }}
              placeholder="Enter coupon code"
              autoCapitalize="characters"
              containerStyle={{ flex: 1 }}
              accessibilityLabel="Coupon code"
            />
            <TouchableOpacity
              style={styles.applyBtn}
              onPress={() => applyCoupon()}
              disabled={applyingCoupon || !couponCode.trim()}
            >
              <Text style={styles.applyBtnText}>{applyingCoupon ? '...' : 'Apply'}</Text>
            </TouchableOpacity>
          </View>
          <AvailableCoupons service="grooming" orderValue={subtotal} packageId={groomingDraft.packageId} appliedCode={couponApplied && discount > 0 ? couponCode : undefined} onApply={applyCoupon} />
          {couponApplied && discount > 0 && (
            <View style={styles.couponSuccessRow}>
              <Icon name="check" size={14} color={colors.success} />
              <Text style={styles.couponSuccess}>{inr(discount)} discount applied!</Text>
              <TouchableOpacity onPress={dropCoupon} hitSlop={10} style={{ marginLeft: 'auto' }} accessibilityRole="button" accessibilityLabel="Remove the coupon"><Text style={styles.policyLink}>Remove</Text></TouchableOpacity>
            </View>
          )}
        </Section>

        {website && rules?.enabled && quote && quote.points > 0 ? (
          <Section title="Reward points">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: spacing[3] }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>Use my points</Text>
                <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
                  {quote.points} points available{quote.points < (rules.minRedeem ?? 0) ? ` · usable from ${rules.minRedeem}` : ` · up to ${rules.maxPct}% of the bill`}
                </Text>
              </View>
              <Switch
                value={groomingDraft.usePoints}
                onValueChange={togglePoints}
                disabled={quoting || quote.points < (rules.minRedeem ?? 0)}
                accessibilityLabel="Use my reward points"
              />
            </View>
          </Section>
        ) : null}

        {/* Payment Method */}
        <Section title="Payment Method">
          <View style={styles.paymentList}>
            {payOptions.map((opt) => {
              const active = groomingDraft.paymentMethod === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.payOpt, active && styles.payOptActive]}
                  onPress={() => updateGroomingDraft({ paymentMethod: opt.value })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.8}
                >
                  <View style={[styles.payIcon, active && styles.payIconActive]}>
                    <Icon name={opt.icon} size={18} color={active ? colors.white : colors.brandBrown} />
                  </View>
                  <View style={styles.payText}>
                    <Text style={styles.payOptText}>{opt.label}</Text>
                    <Text style={styles.payHint}>{opt.hint}</Text>
                  </View>
                  <View style={[styles.radio, active && styles.radioActive]}>
                    {active && <View style={styles.radioDot} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          {owedFees.mustPayOnline && (
            <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[2] }}>
              Pay after service is switched off for now because of recent late cancellations.
            </Text>
          )}
        </Section>

        {/* Price breakdown */}
        {website ? (
          <Section title="Price">
            {quote ? (
              <>
                <Row label="Subtotal" value={`${inr(quote.subtotal - feesTotal)}`} />
                {(quote.partnerDisc ?? 0) > 0 && (
                  <Row label={`${(groomingDraft.requestedPartnerName ?? 'Partner').split(' ')[0]}'s partner discount (${quote.partnerPct}%)`} value={`-${inr(quote.partnerDisc ?? 0)}`} valueStyle={{ color: colors.success }} />
                )}
                {quote.discount > 0 && <Row label={`Coupon ${quote.coupon}`} value={`-${inr(quote.discount)}`} valueStyle={{ color: colors.success }} />}
                {quote.ptsDiscount > 0 && <Row label={`${quote.pointsUsed} points`} value={`-${inr(quote.ptsDiscount)}`} valueStyle={{ color: colors.success }} />}
                {feeLines.map((l) => <Row key={l.label} label={l.label} value={`+${inr(l.price)}`} />)}
                <Row label={groomingDraft.paymentMethod === 'cash_after_service' ? 'You pay the partner' : 'Total'} value={`${inr(quote.total)}`} bold />
                <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[2] }}>Same price as on wagandtails.in for {quote.cityName}{(quote.partnerDisc ?? 0) > 0 ? `, less ${(groomingDraft.requestedPartnerName ?? 'the partner').split(' ')[0]}'s discount` : ''}.</Text>
              </>
            ) : quoteError ? (
              <TouchableOpacity onPress={() => refreshQuote(groomingDraft.couponCode, groomingDraft.usePoints).catch(() => {})}>
                <Text style={{ fontFamily: 'Inter', fontSize: 13, color: colors.error }}>{quoteError} Tap to try again.</Text>
              </TouchableOpacity>
            ) : (
              <Bones what="the price" style={{ gap: 12 }}><Bone w="100%" h={14} /><Bone w="100%" h={14} /><Bone w="70%" h={14} /></Bones>
            )}
          </Section>
        ) : (
        <Section title="Price">
          <Row label="Subtotal" value={`${inr(subtotal)}`} />
          {partnerDiscount > 0 && (
            <Row label={`${(groomingDraft.requestedPartnerName ?? 'Partner').split(' ')[0]}'s partner discount (${partnerPct}%)`} value={`-${inr(partnerDiscount)}`} valueStyle={{ color: colors.success }} />
          )}
          {discount > 0 && <Row label="Coupon discount" value={`-${inr(discount)}`} valueStyle={{ color: colors.success }} />}
          <Row label={groomingDraft.paymentMethod === 'cash_after_service' ? 'You pay the partner' : 'Total'} value={`${inr(total)}`} bold />
          {groomingDraft.assignmentMode === 'any' && (
            <Text style={{ fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[2] }}>
              The final amount is confirmed when a partner accepts and may be lower if they offer a discount.
            </Text>
          )}
        </Section>
        )}

        <Button onPress={handleConfirm} fullWidth loading={loading} disabled={website && (!quote || quoting)} style={styles.cta}>
          Confirm Booking · {inr(total)}
        </Button>
        <Text style={styles.policyLine}>
          By booking you agree to our cancellation rules.{' '}
          <Text style={styles.policyLink} onPress={() => setPolicyOpen(true)} accessibilityRole="link">Cancellation policy</Text>
        </Text>
      </ScrollView>
      <PolicySheet visible={policyOpen} onClose={() => setPolicyOpen(false)} />
      <PaymentFailedSheet
        visible={!!unpaid}
        amount={unpaid?.amount ?? total}
        title={`${pkg?.name ?? 'Grooming'} · ${groomingDraft.pet?.name ?? 'your pet'}`}
        when={groomingDraft.scheduledAt ? new Date(groomingDraft.scheduledAt) : null}
        until={heldUntil(unpaid?.createdAt)}
        paying={paying}
        error={payError}
        checking={checking}
        onPay={payAgain}
        onClose={payLater}
      />

      {loading && groomingDraft.assignmentMode !== 'specific' && (
        <View style={styles.overlay} pointerEvents="auto">
          <ActivityIndicator size="large" color={colors.brandBrown} />
          <Text style={styles.overlayText}>Finding a partner for you…</Text>
        </View>
      )}
    </KeyboardAvoidingView></SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({ label, value, bold, valueStyle }: { label: string; value: string; bold?: boolean; valueStyle?: object }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.bold, valueStyle]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  policyLine: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, textAlign: 'center', marginTop: spacing[3] },
  policyLink: { color: colors.brandBrown, fontWeight: '700', textDecorationLine: 'underline' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(250,246,241,0.94)', alignItems: 'center', justifyContent: 'center', gap: spacing[4] },
  overlayText: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.brandBrown },
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  backText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  section: { marginBottom: spacing[5] },
  sectionLabel: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing[2] },
  sectionBody: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  rowLabel: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted },
  rowValue: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textPrimary, fontWeight: '500', maxWidth: '60%', textAlign: 'right' },
  bold: { fontWeight: '800', fontSize: typography.fontSize.base, color: colors.brandBrown },
  couponRow: { flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start' },
  applyBtn: { backgroundColor: colors.brandBrown, borderRadius: radii.md, paddingHorizontal: spacing[4], height: 52, justifyContent: 'center' },
  applyBtnText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '700', color: colors.white },
  couponSuccessRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing[2] },
  couponSuccess: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.success, fontWeight: '600' },
  paymentList: { gap: spacing[3] },
  payOpt: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[4], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  payOptActive: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  payIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.biscuitLight },
  payIconActive: { backgroundColor: colors.brandBrown },
  payText: { flex: 1, minWidth: 0 },
  payOptText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '700', color: colors.textPrimary },
  payHint: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  cta: { marginTop: spacing[4] },
});
