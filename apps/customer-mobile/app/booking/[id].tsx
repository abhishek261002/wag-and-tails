import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Linking,
} from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { missedTime, MISSED_LABEL } from '../../src/lib/missed';
import { SafeAreaView } from '../../src/components/Screen';
import { Button, Card, Badge, Icon, useElapsedSeconds, PageState, inr, paymentLabel, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { format } from 'date-fns';
import { PartnerChoice, type PartnerChoiceValue } from '../../src/components/PartnerChoice';
import { goBack } from '../../src/lib/nav';
import { LiveTrackingTile } from '../../src/components/LiveTrackingTile';
import { CodeTile } from '../../src/components/CodeTile';
import { WalkRouteCard } from '../../src/components/WalkRouteCard';
import { CancelSheet, TeamSheet } from '../../src/components/CancelSheet';
import type { BookingMoney, CancelQuote } from '@wag/api-client';
import { canPayNow, heldUntil, isUnconfirmed, isUncertain, payForBooking } from '../../src/lib/payAgain';
import { useBooking } from '../../src/hooks/useBooking';


const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending_payment: 'Pending Payment',
  confirmed: 'Confirmed',
  needs_partner: 'Finding Partner',
  assigned: 'Partner Assigned',
  partner_on_the_way: 'Partner On The Way',
  arrived: 'Partner Arrived',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  searching_partner: 'Searching Partner',
  accepted: 'Partner Accepted',
  expired: 'Expired',
};

/** "partially_refunded" -> "Partially refunded". */
const sentence = (v: unknown) => { const t = String(v ?? '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
/** The customer moved it themselves: that line says "Rescheduled", not the status it went back to. */
const movedNote = (note?: string | null) => !!note && note.startsWith('Rescheduled by the customer');

// A job is under way (or about to be): its status and codes can change while this page is open.
const UNDER_WAY = ['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress'];
// Every stage before the partner sets off; a walk request is 'searching_partner', then 'accepted'.
// Once the partner has set off the drawer sends the customer to the team instead of cancelling.
const CANCELLABLE = ['pending_payment', 'confirmed', 'needs_partner', 'searching_partner', 'assigned', 'accepted', 'partner_on_the_way', 'arrived'];
const RESCHEDULABLE = ['confirmed', 'needs_partner', 'assigned'];

export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { booking, failed, load } = useBooking(id, (b) => (UNDER_WAY.includes(b.status) ? 5_000 : ['needs_partner', 'searching_partner'].includes(b.status) ? 10_000 : ['confirmed', 'pending_payment'].includes(b.status) ? 30_000 : 0));
  const [sheet, setSheet] = useState<'cancel' | 'reschedule' | null>(null);
  const [quote, setQuote] = useState<CancelQuote | null>(null);
  const [money, setMoney] = useState<BookingMoney | null>(null);
  // The customer's own rating of this visit (the booking itself does not carry it).
  const [myReview, setMyReview] = useState<{ rating: number } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [redispatching, setRedispatching] = useState(false);
  const [pick, setPick] = useState<PartnerChoiceValue>({ assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });

  // What cancelling or moving costs right now (also tells us if the partner is late), where a refund stands, and the
  // customer's own rating: asked for beside the booking. What is shown stays until the new answer is in.
  const beside = useCallback((b: any) => {
    if (!id) return;
    if (CANCELLABLE.includes(b.status)) wagApi.bookings.cancelQuote(id).then(setQuote).catch(() => {});
    else setQuote(null);
    if (b.status === 'cancelled') wagApi.bookings.money(id).then(setMoney).catch(() => {});
    else setMoney(null);
    if (b.status === 'completed') wagApi.bookings.getReview(id).then((r) => setMyReview(r ? { rating: r.rating } : null)).catch(() => {});
    else setMyReview(null);
  }, [id]);
  const latest = useRef<any>(null);
  latest.current = booking;
  useEffect(() => { if (booking) beside(booking); }, [booking, beside]);
  // On every return (from rating or moving the booking, say), and now and then: a charge can start as the time nears.
  useFocusEffect(useCallback(() => {
    if (latest.current) beside(latest.current);
    const t = setInterval(() => { if (latest.current) beside(latest.current); }, 30_000);
    return () => clearInterval(t);
  }, [beside]));

  // A walk's end code is held back until the booked time has passed, as on the live walk screen.
  const walkSeconds = useElapsedSeconds(booking?.sessionStartedAt, booking?.type === 'walking' && booking?.status === 'in_progress');

  const sendRedispatch = async (v: PartnerChoiceValue) => {
    setRedispatching(true);
    try {
      await wagApi.bookings.redispatch(id!, {
        assignmentMode: v.assignmentMode,
        requestedPartnerId: v.requestedPartnerId ?? undefined,
      });
      setChoosing(false);
      await load();
    } catch (err: any) {
      Alert.alert('Could not send request', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
      await load();
    } finally {
      setRedispatching(false);
    }
  };

  // A walk nobody has accepted yet is still only a request.
  const searching = booking && ['needs_partner', 'searching_partner'].includes(booking.status) && !booking.partnerId && !booking.deskGroomer;
  const isRequest = booking?.type === 'walking' && booking?.status === 'searching_partner';
  const cancelLabel = isRequest ? 'Cancel Request' : 'Cancel Booking';

  // The cancel drawer shows the charge or "free", the refund and the reasons; the numbers always come fresh from the server.
  const handleCancel = () => {
    setQuote(null);
    setSheet('cancel');
    wagApi.bookings.cancelQuote(id!).then(setQuote).catch(() => { setSheet(null); Alert.alert('Could not check this booking', 'Please try again.'); });
  };

  const confirmCancel = async (reason: string) => {
    try {
      await wagApi.bookings.cancel(id!, reason);
      setSheet(null);
    } catch (err: any) {
      Alert.alert('Could not cancel', err?.response?.data?.message ?? err?.message ?? 'Could not cancel booking');
    }
    await load();
  };

  // The groomer gave the job back: the customer picks what happens next.
  const [choosingNext, setChoosingNext] = useState<'find_someone' | 'cancel' | null>(null);
  const chooseAfterWithdrawal = async (choice: 'find_someone' | 'new_time' | 'cancel') => {
    if (!id) return;
    if (choice === 'new_time') { router.push({ pathname: '/booking/reschedule', params: { id } } as any); return; }
    if (choice === 'cancel' && !(await new Promise<boolean>((yes) => Alert.alert('Cancel this booking?', 'You get a full refund, and your coupon and points back.', [
      { text: 'No', style: 'cancel', onPress: () => yes(false) },
      { text: 'Yes, cancel', style: 'destructive', onPress: () => yes(true) },
    ], { cancelable: true, onDismiss: () => yes(false) })))) return;
    setChoosingNext(choice);
    try {
      await wagApi.bookings.chooseAfterWithdrawal(id, choice);
    } catch (err: any) {
      Alert.alert('Could not save your choice', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
    } finally {
      setChoosingNext(null);
      await load();
    }
  };

  // An unpaid online booking: pay it from here, on the same booking.
  const [paying, setPaying] = useState(false);
  // Paid already, but the server has not confirmed it: offer to check again, never to pay again.
  const [checking, setChecking] = useState(false);
  useEffect(() => { if (id) isUnconfirmed('booking', id).then(setChecking); }, [id, booking]);
  const payNow = async () => {
    if (!booking) return;
    setPaying(true);
    try {
      await payForBooking(booking.id, `${booking.packageName ?? 'Grooming'} for ${booking.petName ?? 'your pet'}`);
      await load();
    } catch (err: any) {
      setChecking(isUncertain(err));
      Alert.alert(isUncertain(err) ? 'Still checking' : 'Payment didn\'t go through', err?.response?.data?.message ?? err?.message ?? 'Please try again. No money was taken.');
      await load();
    } finally {
      setPaying(false);
    }
  };

  const handleCall = () => {
    const phone: string | undefined = booking?.partner?.user?.phone;
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Could not open the dialer', phone));
  };

  const handleMessage = () => {
    router.push({ pathname: '/messaging/[bookingId]', params: { bookingId: id! } } as any);
  };

  const handleReschedule = () => {
    // Close to the time the app cannot move it: the drawer sends the customer to the team.
    if (quote && quote.reschedule.outcome !== 'free') { setSheet('reschedule'); return; }
    router.push({ pathname: '/booking/reschedule', params: { id: id! } } as any);
  };

  const handleRate = () => {
    if (booking?.partner) {
      router.push({ pathname: '/booking/rate', params: { id: id! } } as any);
    }
  };

  if (!booking) {
    return <PageState failed={failed} onRetry={load} onBack={() => goBack()} what="this booking" />;
  }

  const isGrooming = booking.type === 'grooming';
  // The team gave it to one of their own groomers, who is not in the app: it is arranged, not still being looked for.
  const ownGroomer: string | null = booking.status === 'needs_partner' ? booking.deskGroomer ?? null : null;
  const missed = missedTime(booking);
  const statusLabel = missed ? MISSED_LABEL : ownGroomer ? 'Groomer Assigned' : STATUS_LABELS[booking.status] ?? booking.status;
  const isCompleted = booking.status === 'completed';
  const isCancelled = booking.status === 'cancelled';
  const walkMinutes = booking.durationMinutes ?? 30;
  const endCodeReady = isGrooming || walkSeconds >= walkMinutes * 60;
  const partnerWord = isGrooming ? 'groomer' : 'walker';
  const unpaidNow = canPayNow(booking) || (checking && booking.status === 'pending_payment');
  const until = heldUntil(booking.createdAt);
  const partnerPhone: string | undefined = booking.partner?.user?.phone;
  const partnerName = booking.partner?.user?.profile
    ? `${booking.partner.user.profile.firstName} ${booking.partner.user.profile.lastName}`
    : null;
  const canContact = !!partnerName && !isCompleted && !isCancelled;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.pageTitle}>{isGrooming ? 'Grooming Booking' : 'Dog Walk'}</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Status */}
        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusIconBox}>
              <Icon name={isGrooming ? 'scissors' : 'route'} size={22} color={colors.marigoldDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>{unpaidNow ? 'Waiting for payment' : statusLabel}</Text>
              <Text style={styles.bookingId}>Booking #{booking.id.slice(-8).toUpperCase()}</Text>
            </View>
            <Badge
              variant={isCompleted ? 'success' : isCancelled ? 'error' : 'warning'}
              label={statusLabel}
            />
          </View>
        </Card>

        {missed && (
          <View style={styles.payCard}>
            <Text style={styles.payTitle}>We're sorry, nobody could take this booking in time</Text>
            <Text style={styles.paySub}>You can cancel it below at no charge and book a new time, or message our team and we'll help you.</Text>
            <Button variant="outline" onPress={() => router.push({ pathname: '/support', params: { bookingId: booking.id } } as any)} fullWidth>Contact our team</Button>
          </View>
        )}

        {/* A finished walk: the route the walker took, how far and how long. */}
        {!isGrooming && isCompleted && <WalkRouteCard bookingId={booking.id} />}

        {/* The groomer cannot make it: say sorry and let the customer choose (policy 5.4, 5.5). */}
        {(booking as any).withdrawChoice === 'pending' || (booking as any).withdrawChoice === 'new_time' ? (
          <View style={styles.payCard}>
            <Text style={styles.payTitle}>We're sorry, your groomer can't make it</Text>
            <Text style={styles.paySub}>Tell us what you'd like. If you cancel, you get a full refund and your coupon and points back.</Text>
            <Button onPress={() => chooseAfterWithdrawal('find_someone')} loading={choosingNext === 'find_someone'} disabled={!!choosingNext} fullWidth>Find someone else</Button>
            <Button variant="outline" onPress={() => chooseAfterWithdrawal('new_time')} disabled={!!choosingNext} fullWidth style={{ marginTop: spacing[2] }}>Choose a new time</Button>
            <Button variant="outline" onPress={() => chooseAfterWithdrawal('cancel')} loading={choosingNext === 'cancel'} disabled={!!choosingNext} fullWidth style={{ marginTop: spacing[2] }}>Cancel with a full refund</Button>
          </View>
        ) : null}

        {/* An online booking nobody has paid for yet: pay it here, on this same booking. */}
        {unpaidNow && (
          <View style={styles.payCard}>
            <Text style={styles.payTitle}>{checking ? 'We are checking your payment' : 'Pay to keep your slot'}</Text>
            <Text style={styles.paySub}>
              {checking ? "Your payment was made, but we could not confirm it yet. Please don't pay again." : until ? `Your time is held until ${format(until, 'h:mm a').toLowerCase()}. After that it may be given to someone else.` : 'Your time is held for a short while. After that it may be given to someone else.'}
            </Text>
            <Button onPress={payNow} loading={paying} fullWidth>{checking ? 'Check again' : `Pay ${inr(booking.total)} now`}</Button>
          </View>
        )}

        {/* A cancelled booking: where the refund or the charge stands. */}
        {isCancelled && money && (money.refund || money.fee) && (
          <View style={styles.moneyCard}>
            {money.refund && (
              <>
                <Text style={styles.moneyTitle}>
                  {money.refund.status === 'paid' ? `Refund of ${inr(money.refund.amount)} approved`
                    : money.refund.status === 'rejected' ? 'Refund not approved'
                    : `Refund of ${inr(money.refund.amount)} · waiting for approval`}
                </Text>
                <Text style={styles.moneySub}>
                  {money.refund.status === 'rejected' ? (money.refund.note || 'Please contact our team.') : money.refund.status === 'paid' && money.refund.mode !== 'online' ? 'Sent to you by UPI.' : money.timing}
                </Text>
              </>
            )}
            {money.fee && money.fee.status !== 'applied' && (
              <Text style={[styles.moneySub, money.refund ? { marginTop: spacing[2] } : null]}>
                {money.fee.status === 'waived' ? 'The cancellation charge was removed.'
                  : money.fee.status === 'owed' ? `A ${inr(money.fee.amount)} cancellation charge will be added to your next booking.`
                  : `A ${inr(money.fee.amount)} cancellation charge was kept.`}
              </Text>
            )}
          </View>
        )}

        {/* Only when the partner is more than 30 minutes late: the one thing worth a card on this page. */}
        {quote?.partnerLate && (
          <View style={styles.lateCard}>
            <View style={styles.lateIcon}><Icon name="clock" size={20} color={colors.marigoldDark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.lateTitle}>Your {partnerWord} is running late</Text>
              <Text style={styles.lateSub}>You can cancel for free and get a full refund, or message them.</Text>
            </View>
          </View>
        )}

        {/* Notifications and the Home strip open this page, so the live map has to be reachable from here. */}
        {(booking.status === 'partner_on_the_way' || (!isGrooming && booking.status === 'in_progress')) && !booking.wpGroomer && (
          <Button
            onPress={() => router.push({ pathname: booking.status === 'in_progress' ? '/booking/walking/live' : '/booking/confirmed', params: { id } } as any)}
            fullWidth
            leftIcon={<Icon name="route" size={16} color={colors.white} />}
            style={{ marginBottom: spacing[4] }}
          >
            {booking.status === 'in_progress' ? 'See the walk live' : `See where your ${partnerWord} is`}
          </Button>
        )}

        {/* The codes the customer reads out: start once the partner has arrived, end once the job is running. */}
        {booking.status === 'arrived' && !!booking.startOtp && (
          <CodeTile kind="start" code={booking.startOtp} hint={`Share this with your ${partnerWord} to start`} />
        )}
        {booking.status === 'in_progress' && !!booking.endOtp && endCodeReady && (
          <CodeTile kind="end" code={booking.endOtp} hint={isGrooming ? 'Share this with your groomer once the session is done' : 'Share this with your walker to finish the walk'} />
        )}
        {booking.status === 'in_progress' && !endCodeReady && (
          <Card style={styles.statusCard}>
            <Text style={styles.bookingId}>Your end code will appear here when the {walkMinutes} minutes of the walk are over.</Text>
          </Card>
        )}

        {/* Dispatch: the chosen partner's answer, or asking the customer to choose again */}
        {searching && !missed && booking.dispatch?.mode === 'specific' && (
          <Card style={styles.statusCard}>
            {booking.dispatch.state === 'awaiting_partner' && (
              <Text style={styles.statusTitle}>
                Waiting for {booking.dispatch.requestedPartnerName ?? 'your partner'} to respond
                {booking.dispatch.expiresAt ? ` · until ${format(new Date(booking.dispatch.expiresAt), 'h:mm a')}` : ''}
              </Text>
            )}
            {(booking.dispatch.state === 'rejected' || booking.dispatch.state === 'expired') && (
              <>
                <Text style={styles.statusTitle}>
                  {booking.dispatch.state === 'rejected'
                    ? `${booking.dispatch.requestedPartnerName ?? 'Your partner'} can't take this booking`
                    : `${booking.dispatch.requestedPartnerName ?? 'Your partner'} didn't respond in time`}
                </Text>
                <Text style={[styles.bookingId, { marginBottom: spacing[3] }]}>Choose someone else, or let any available partner accept.</Text>
              </>
            )}
            <View style={{ gap: spacing[2] }}>
              {booking.dispatch.state !== 'awaiting_partner' && (
                <Button onPress={() => sendRedispatch({ assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null })} loading={redispatching} fullWidth>
                  Let anyone accept
                </Button>
              )}
              <Button variant="outline" onPress={() => setChoosing(!choosing)} fullWidth>
                {choosing ? 'Close' : 'Choose another partner'}
              </Button>
            </View>
          </Card>
        )}
        {searching && !missed && choosing && (
          <Card style={styles.statusCard}>
            <PartnerChoice
              type={isGrooming ? 'grooming' : 'walking'}
              petId={booking.petId}
              addressId={booking.addressId}
              cityId={(booking as any).wpCityId}
              at={booking.scheduledAt ? String(booking.scheduledAt) : null}
              minutes={booking.durationMinutes}
              packageId={(booking as any).packageId}
              value={pick}
              onChange={setPick}
            />
            <View style={{ marginTop: spacing[3] }}>
              <Button onPress={() => sendRedispatch(pick)} loading={redispatching} disabled={pick.assignmentMode === 'specific' && !pick.requestedPartnerId} fullWidth>
                {pick.assignmentMode === 'specific' ? `Send request to ${pick.requestedPartnerName ?? 'partner'}` : 'Let anyone accept'}
              </Button>
            </View>
          </Card>
        )}

        {/* Live location: only while the partner is on the way */}
        {booking.status === 'partner_on_the_way' && booking.partnerId && <LiveTrackingTile booking={booking} />}

        {/* Pet & Service */}
        <Section title="Pet & Service">
          <Row label="Pet" value={[...new Set([booking.petName, booking.petBreed].filter(Boolean))].join(' · ')} />
          {!!booking.petSize && <Row label="Size" value={sentence(booking.petSize)} />}
          {isGrooming && <Row label="Package" value={booking.packageName ?? '—'} />}
          {!isGrooming && <Row label="Duration" value={`${booking.durationMinutes} min walk`} />}
          {booking.addOns?.length > 0 && (
            <Row label="Add-ons" value={booking.addOns.map((a: any) => a.name).join(', ')} />
          )}
          {booking.scheduledAt && (
            <Row label="Date & Time" value={format(new Date(booking.scheduledAt), 'EEE, d MMM yyyy · h:mm a')} />
          )}
          <Row label="Address" value={booking.addressLine} />
          {booking.notes && <Row label="Note" value={booking.notes} />}
        </Section>

        {/* Pet Care Notes — always visible */}
        {booking.petCareNotes && (
          <View style={styles.careNoteBlock}>
            <View style={styles.careNoteTitleRow}>
              <Icon name="doc" size={13} color={colors.warning} />
              <Text style={styles.careNoteTitle}>Pet Care Notes</Text>
            </View>
            <Text style={styles.careNoteBody}>{booking.petCareNotes}</Text>
          </View>
        )}

        {/* One of the team's own groomers: no app, so no tracking, codes or chat */}
        {!!ownGroomer && (
          <Section title="Your Groomer">
            <Row label="Name" value={ownGroomer} />
            <Text style={styles.bookingId}>Our team has arranged this groomer for you. For anything about the visit, contact our team.</Text>
          </Section>
        )}

        {/* Partner info */}
        {partnerName && (
          <Section title="Your Partner">
            <Row label="Name" value={partnerName} />
            {booking.partner?.rating != null && <Row label="Rating" value={(booking.partner.reviewCount ?? 0) > 0 ? `${Number(booking.partner.rating).toFixed(1)} (${booking.partner.reviewCount})` : 'New'} />}
            <Row label="Jobs done" value={`${booking.partner.completedJobs ?? 0} jobs`} />
            {canContact && (
              <View style={styles.contactRow}>
                {!!partnerPhone && (
                  <Button onPress={handleCall} variant="outline" style={{ flex: 1 }} leftIcon={<Icon name="phone" size={16} color={colors.brandBrown} />}>
                    {`Call ${booking.partner?.user?.profile?.firstName ?? ''}`.trim()}
                  </Button>
                )}
                <Button onPress={handleMessage} variant="outline" style={{ flex: 1 }} leftIcon={<Icon name="chat" size={16} color={colors.brandBrown} />}>
                  Message
                </Button>
              </View>
            )}
          </Section>
        )}

        {/* Payment receipt */}
        <Section title="Receipt">
          <Row label="Subtotal" value={`${inr(booking.subtotal)}`} />
          {(booking.discountSource === 'partner' || booking.discountSource === 'stacked') && Number(booking.partnerDiscountAmount) > 0 && (
            <Row label={`${partnerName ? partnerName.split(' ')[0] + "'s partner" : 'Partner'} discount (${Number(booking.partnerDiscountPct)}%)`} value={`-${inr(booking.partnerDiscountAmount)}`} valueColor={colors.success} />
          )}
          {booking.discountSource !== 'partner' && Number(booking.discount) > 0 && (
            <Row label={booking.wpRef ? 'Coupon and points' : 'Coupon discount'} value={`-${inr(booking.discount)}`} valueColor={colors.success} />
          )}
          {Number(booking.feesAmount ?? 0) > 0 && <Row label="Earlier cancellation charges" value={`+${inr(booking.feesAmount)}`} />}
          {/* A booking that was cancelled owes nothing, so it must not say "You pay the partner" or "pending". */}
          <Row label={booking.paymentMethod === 'cash_after_service' && !['cancelled', 'expired', 'refunded'].includes(booking.status) ? (booking.paymentStatus === 'paid' ? 'Paid to the partner' : 'You pay the partner') : 'Total'} value={`${inr(booking.total)}`} bold />
          <Row label="Payment" value={paymentLabel(booking.paymentMethod) || '—'} />
          {!(['cancelled', 'expired'].includes(booking.status) && booking.paymentStatus === 'pending') && <Row label="Status" value={booking.paymentStatus ? sentence(booking.paymentStatus) : '—'} />}
        </Section>

        {/* Status timeline */}
        {booking.statusHistory?.length > 0 && (
          <Section title="Status Timeline">
            {[...booking.statusHistory].reverse().map((h: any, i: number) => (
              <View key={i} style={styles.timelineRow}>
                <View style={styles.timelineDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.timelineStatus}>
                    {movedNote(h.note) ? 'Rescheduled' : STATUS_LABELS[h.status] ?? h.status}
                  </Text>
                  <Text style={styles.timelineDate}>
                    {format(new Date(h.changedAt), 'd MMM, h:mm a')}
                  </Text>
                  {h.note && !movedNote(h.note) && <Text style={styles.timelineNote}>{h.note}</Text>}
                </View>
              </View>
            ))}
          </Section>
        )}

        {/* Actions */}
        <View style={styles.actions}>
          {RESCHEDULABLE.includes(booking.status) && (
            <Button
              onPress={handleReschedule}
              variant="outline"
              fullWidth
              leftIcon={<Icon name="cal" size={16} color={colors.brandBrown} />}
              style={styles.actionBtn}
            >
              Reschedule
            </Button>
          )}
          {isCompleted && !myReview && (
            <Button
              onPress={handleRate}
              fullWidth
              leftIcon={<Icon name="star" size={16} color={colors.white} variant="fill" />}
              style={styles.actionBtn}
            >
              Rate & Review
            </Button>
          )}
          {isCompleted && myReview && (
            <View style={styles.ratedRow} accessibilityLabel={`You rated this visit ${myReview.rating} out of 5`}>
              <Icon name="star" size={16} color={colors.marigold} variant="fill" />
              <Text style={styles.ratedText}>You rated this visit {myReview.rating} out of 5. Thank you!</Text>
            </View>
          )}
          {isCompleted && booking.wpRef && booking.completedAt && Date.now() - new Date(booking.completedAt).getTime() < 24 * 3600_000 && (
            <Button
              onPress={() => router.push({ pathname: '/account/complaints', params: { ref: booking.wpRef } } as any)}
              variant="outline"
              fullWidth
              leftIcon={<Icon name="alert" size={16} color={colors.brandBrown} />}
              style={styles.actionBtn}
            >
              Report a problem
            </Button>
          )}
          {CANCELLABLE.includes(booking.status) && (
            <Button
              onPress={handleCancel}
              variant="destructive"
              fullWidth
              style={styles.actionBtn}
            >
              {cancelLabel}
            </Button>
          )}
        </View>
      </ScrollView>

      <CancelSheet visible={sheet === 'cancel'} quote={quote} noun={isRequest ? 'request' : isGrooming ? 'booking' : 'walk'} onClose={() => setSheet(null)} onConfirm={confirmCancel} />
      <TeamSheet
        visible={sheet === 'reschedule'}
        title={`Reschedule this ${isGrooming ? 'booking' : 'walk'}?`}
        headline="It is close to your appointment time"
        body={quote?.rescheduleBody ?? 'Please call or message our team and we will help you.'}
        onClose={() => setSheet(null)}
      />
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

function Row({ label, value, bold, valueColor }: { label: string; value: string; bold?: boolean; valueColor?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.rowBold, valueColor ? { color: valueColor } : {}]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  pageTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[16] },
  statusCard: { marginBottom: spacing[4], padding: spacing[4] },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  statusIconBox: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  bookingId: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  section: { marginBottom: spacing[4] },
  sectionLabel: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing[2] },
  sectionCard: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  rowLabel: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, flex: 1 },
  rowValue: { fontFamily: 'Inter', fontSize: 13, color: colors.textPrimary, fontWeight: '500', maxWidth: '60%', textAlign: 'right' },
  rowBold: { fontWeight: '800', fontSize: 15, color: colors.brandBrown },
  careNoteBlock: { backgroundColor: colors.warningLight, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[4] },
  careNoteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: spacing[2] },
  careNoteTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', color: colors.warning },
  careNoteBody: { fontFamily: 'Inter', fontSize: 14, color: colors.warning, lineHeight: 21 },
  timelineRow: { flexDirection: 'row', gap: spacing[3], paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.marigold, marginTop: 4 },
  timelineStatus: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  timelineDate: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  timelineNote: { fontFamily: 'Inter', fontSize: 12, color: colors.textSecondary, fontStyle: 'italic' },
  actions: { gap: spacing[3], marginTop: spacing[2] },
  actionBtn: {},
  ratedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: spacing[3] },
  ratedText: { fontFamily: 'Inter', fontSize: 14, color: colors.textSecondary },
  payCard: { backgroundColor: colors.marigoldBg, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[4], borderWidth: 1, borderColor: colors.marigold },
  payTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  paySub: { fontFamily: 'Inter', fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginTop: 4, marginBottom: spacing[3] },
  contactRow: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[3] },
  moneyCard: { backgroundColor: colors.biscuitLighter, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[4] },
  moneyTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  moneySub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginTop: 3 },
  lateCard: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.marigoldBg, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[4], borderWidth: 1, borderColor: colors.marigold },
  lateIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  lateTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  lateSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginTop: 3 },
});
