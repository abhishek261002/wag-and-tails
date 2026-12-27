import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { format } from 'date-fns';
import { Icon, AddressCard, AddressSheet, CheckoutCard, inr, type IconName, type CheckoutAddress, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { useBookingStore } from '../../../src/store/booking.store';
import { useActiveSearchStore } from '../../../src/store/activeSearch.store';
import { wagApi } from '../../../src/lib/api';
import { PartnerChoice } from '../../../src/components/PartnerChoice';
import { OptionRow } from '../../../src/components/OptionRow';
import { BookingFooter } from '../../../src/components/BookingFooter';
import { PolicySheet } from '../../../src/components/CancelSheet';
import { useWalkPrice } from '../../../src/lib/walkPrice';
import { useOwedFees } from '../../../src/lib/owedFees';
import { dismissFlow, goBack, goTab } from '../../../src/lib/nav';
import { useHoldPage } from '../../../src/hooks/useHoldPage';
import { useBookingConfig, websiteCity } from '../../../src/lib/website';
import { useRemembered } from '../../../src/lib/cached';

const WALKER_ROWS = {
  anyTitle: 'First available walker',
  anyDetail: 'Sent to walkers nearby. The first to accept gets it.',
  pickTitle: 'Choose a walker',
  pickDetail: 'Pick one who serves your area',
};

/** Everything about the walk on one page, with the price and how it is paid, before anything is booked. */
export default function WalkCheckoutScreen() {
  const bookingCfg = useBookingConfig();
  const { walkDraft, updateWalkDraft, resetWalkDraft } = useBookingStore();
  const startSearch = useActiveSearchStore((s) => s.start);
  const { price, failed: priceFailed, loaded: priceLoaded, retry: retryPrice } = useWalkPrice(walkDraft.durationMinutes);
  const [addresses, setAddresses] = useRemembered<CheckoutAddress[]>('addresses');
  const [addressFailed, setAddressFailed] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  useHoldPage(loading);
  const [policyOpen, setPolicyOpen] = useState(false);
  // The addresses known when "Add new address" was pressed, so the new one can be picked on the way back.
  const beforeAdding = useRef<string[] | null>(null);

  const loadAddresses = useCallback(() => {
    setAddressFailed(false);
    wagApi.client.get<any>('/users/me').then((u) => {
      const list: CheckoutAddress[] = u?.addresses ?? [];
      setAddresses(list);
      const added = beforeAdding.current ? list.find((a) => !beforeAdding.current!.includes(a.id)) : undefined;
      beforeAdding.current = null;
      const current = useBookingStore.getState().walkDraft.addressId;
      const next = added
        ?? list.find((a) => a.id === current)
        ?? list.find((a) => a.isDefault)
        ?? list[0]
        ?? null;
      updateWalkDraft({ addressId: next?.id ?? null, addressLine: next ? `${next.line1}, ${next.city}` : '' });
    }).catch(() => setAddressFailed(true));
  }, [updateWalkDraft]);
  // On every return, so an address added from the next screen appears.
  useFocusEffect(loadAddresses);

  const address = addresses?.find((a) => a.id === walkDraft.addressId) ?? addresses?.find((a) => a.isDefault) ?? addresses?.[0] ?? null;
  // The website switches walking on per city. Say so here, before anything is booked.
  const city = websiteCity(bookingCfg, address?.city);
  const walkingOff = !!bookingCfg?.connected && !!address && !!city && city.walking === false;

  // A chosen walker's offer comes off the price when they accept; the server works it out again then.
  const pct = walkDraft.assignmentMode === 'specific' ? walkDraft.requestedPartnerDiscountPct : null;
  const discount = price !== null && pct ? Math.round(price * pct) / 100 : 0;
  const owed = useOwedFees();
  const total = price === null ? null : price - discount + owed.total;

  const handleConfirm = async () => {
    if (walkingOff) return;
    if (!address) {
      Alert.alert('No address', 'Please add a pickup address first.');
      return;
    }
    const { scheduleNow, scheduledAt } = walkDraft;

    setLoading(true);
    try {
      const booking = await wagApi.bookings.createWalkingBooking({
        petId: walkDraft.petId!,
        durationMinutes: walkDraft.durationMinutes,
        scheduleNow,
        scheduledAt: scheduledAt ?? undefined,
        addressId: address.id,
        paymentMethod: walkDraft.paymentMethod,
        assignmentMode: walkDraft.assignmentMode,
        requestedPartnerId: walkDraft.requestedPartnerId ?? undefined,
      });

      if (scheduleNow) {
        // Dispatch to nearby online walkers now: without this call nobody is notified of the request. If it fails,
        // the search banner's own timeout and "Try Again" give the customer a way to recover.
        try {
          await wagApi.client.post(`/walking/${booking.id}/search-partners`);
        } catch (dispatchErr) {
          console.warn('Failed to dispatch walk request to nearby partners:', dispatchErr);
        }
        // No full-screen loader: the search banner (mounted in the root layout) tracks this in the background so the
        // customer can keep using the app while a walker is found.
        startSearch({ bookingId: booking.id, petName: walkDraft.pet?.name ?? 'your dog' });
        resetWalkDraft();
        goTab('/(tabs)/home');
      } else {
        // The steps are finished: Back must not lead into a filled-in form again.
        resetWalkDraft();
        dismissFlow();
        router.push({ pathname: '/booking/confirmed', params: { id: booking.id } } as any);
      }
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === 'PARTNER_NOT_AVAILABLE') {
        updateWalkDraft({ assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        Alert.alert('Walker unavailable', `${data.message}. Please choose another walker or let anyone accept.`);
      } else {
        Alert.alert('Booking failed', data?.message ?? err?.message ?? 'Please try again');
      }
    } finally {
      setLoading(false);
    }
  };

  const whenText = walkDraft.scheduleNow || !walkDraft.scheduledAt ? 'Now' : format(new Date(walkDraft.scheduledAt), 'EEE, d MMM · h:mm a');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Checkout</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AddressCard
          address={address}
          loading={!addresses && !addressFailed}
          failed={addressFailed}
          prefix="Pick up from"
          emptyTitle="Add a pickup address"
          onPress={() => setSheetOpen(true)}
          onRetry={loadAddresses}
        />

        <CheckoutCard title="Your walk">
          <SummaryRow icon="paw" main={walkDraft.pet?.name ?? 'Your dog'} sub={walkDraft.pet?.breed ?? undefined} onEdit={() => router.dismissTo('/booking/walking/select-dog' as any)} editLabel="Change dog" />
          <SummaryRow line icon="clock" main={`${walkDraft.durationMinutes}-minute walk`} amount={price === null ? undefined : inr(price)} onEdit={() => router.dismissTo('/booking/walking/select-duration' as any)} editLabel="Change duration" />
          <SummaryRow line icon="cal" main={whenText} sub={walkDraft.scheduleNow ? 'As soon as a walker accepts' : undefined} onEdit={() => goBack()} editLabel="Change time" />
        </CheckoutCard>

        <CheckoutCard title="Who should walk?">
          <PartnerChoice
            type="walking"
            petId={walkDraft.petId}
            addressId={walkDraft.addressId}
            at={walkDraft.scheduledAt}
            minutes={walkDraft.durationMinutes}
            rows={WALKER_ROWS}
            value={{
              assignmentMode: walkDraft.assignmentMode,
              requestedPartnerId: walkDraft.requestedPartnerId,
              requestedPartnerName: walkDraft.requestedPartnerName,
              requestedPartnerDiscountPct: walkDraft.requestedPartnerDiscountPct,
            }}
            onChange={(v) => updateWalkDraft(v)}
          />
        </CheckoutCard>

        <CheckoutCard title="Payment">
          <OptionRow icon="wallet" title="Pay after the walk" detail="Pay your walker by cash or UPI" />
        </CheckoutCard>

        <CheckoutCard title="Bill details">
          {price !== null && total !== null ? (
            <>
              <BillRow label={`${walkDraft.durationMinutes}-minute walk`} value={inr(price)} />
              {discount > 0 && <BillRow label={`${walkDraft.requestedPartnerName ?? 'Walker'} offers ${pct}% off`} value={`− ${inr(discount)}`} good />}
              {owed.lines.map((l) => <BillRow key={l.label} label={l.label} value={inr(l.price)} />)}
              <View style={styles.rule} />
              <View style={styles.billRow}>
                <Text style={styles.toPay}>You pay the walker</Text>
                <Text style={styles.toPay}>{inr(total)}</Text>
              </View>
              {walkDraft.assignmentMode === 'any' && (
                <Text style={styles.note}>The amount may be lower if the walker who accepts is offering a discount.</Text>
              )}
            </>
          ) : priceFailed || priceLoaded ? (
            <TouchableOpacity onPress={retryPrice} accessibilityRole="button">
              <Text style={styles.note}>Could not get the price. Tap to try again.</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.note}>Getting the price…</Text>
          )}
        </CheckoutCard>
        <Text style={styles.policyLine}>
          By booking you agree to our cancellation rules.{' '}
          <Text style={styles.policyLink} onPress={() => setPolicyOpen(true)} accessibilityRole="link">Cancellation policy</Text>
        </Text>
      </ScrollView>
      <PolicySheet visible={policyOpen} onClose={() => setPolicyOpen(false)} />

      <BookingFooter
        main={total === null ? '—' : inr(total)}
        sub="Pay after the walk"
        label={walkDraft.scheduleNow ? 'Find a walker' : 'Book walk'}
        error={walkingOff ? `Dog walking is not available in ${address?.city} yet.` : undefined}
        loading={loading}
        disabled={loading || walkingOff || !address || total === null}
        onPress={handleConfirm}
      />

      <AddressSheet
        visible={sheetOpen}
        addresses={addresses ?? []}
        selectedId={walkDraft.addressId}
        chooseTitle="Choose pickup address"
        addTitle="Add a pickup address"
        confirmLabel="Pick up here"
        onDismiss={() => setSheetOpen(false)}
        onSelect={(id) => {
          const next = addresses?.find((a) => a.id === id);
          if (next) updateWalkDraft({ addressId: next.id, addressLine: `${next.line1}, ${next.city}` });
          setSheetOpen(false);
        }}
        onAddNew={() => {
          beforeAdding.current = (addresses ?? []).map((a) => a.id);
          setSheetOpen(false);
          router.push('/account/address-new' as any);
        }}
      />
    </SafeAreaView>
  );
}

function SummaryRow({ icon, main, sub, amount, line, onEdit, editLabel }: { icon: IconName; main: string; sub?: string; amount?: string; line?: boolean; onEdit: () => void; editLabel: string }) {
  return (
    <View style={[styles.sumRow, line && styles.sumLine]}>
      <View style={styles.bubble}><Icon name={icon} size={17} color={colors.brandBrown} /></View>
      <View style={styles.grow}>
        <Text style={styles.strong}>{main}</Text>
        {!!sub && <Text style={styles.muted}>{sub}</Text>}
      </View>
      {!!amount && <Text style={styles.amount}>{amount}</Text>}
      <TouchableOpacity onPress={onEdit} hitSlop={{ top: 10, bottom: 10, left: 10, right: 8 }} accessibilityRole="button" accessibilityLabel={editLabel}>
        <Text style={styles.link}>Edit</Text>
      </TouchableOpacity>
    </View>
  );
}

function BillRow({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <View style={styles.billRow}>
      <Text style={styles.billLabel}>{label}</Text>
      <Text style={[styles.billValue, good && { color: colors.success }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  policyLine: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, textAlign: 'center', marginTop: spacing[3] },
  policyLink: { color: colors.brandBrown, fontWeight: '700', textDecorationLine: 'underline' },
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[4], paddingBottom: spacing[6], gap: spacing[3] },
  grow: { flex: 1, minWidth: 0 },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[2] + 2 },
  sumLine: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  bubble: { width: 38, height: 38, borderRadius: radii.full, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  strong: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  muted: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  amount: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  link: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '800', color: colors.marigoldDark },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: spacing[3] },
  billLabel: { flex: 1, fontFamily: 'Inter', fontSize: 13.5, color: colors.textSecondary },
  billValue: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  rule: { height: 1, backgroundColor: colors.borderLight, marginVertical: spacing[3] },
  toPay: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  note: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[2] },
});
