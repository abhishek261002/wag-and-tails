import React, { useCallback, useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share, Animated, ScrollView, Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Appear, Button, LiveMapView, Pop, Icon, PageState, inr, paymentLabel } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { useLiveRoute } from '../../src/hooks/useLiveRoute';
import { wagApi } from '../../src/lib/api';
import { format } from 'date-fns';
import { goHome } from '../../src/lib/nav';
import { CodeTile } from '../../src/components/CodeTile';

const WAITING_STATUSES = new Set(['pending_payment', 'confirmed', 'needs_partner', 'searching_partner']);
const TRACKING_STATUSES = new Set(['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress']);
/** Over without the service happening. */
const ENDED_STATUSES = new Set(['cancelled', 'refunded', 'expired']);

/** The heading and line under it, from what has actually happened to the booking. */
function headlineFor(booking: any): { title: string; line: string } {
  const walk = booking.type === 'walking';
  const who = walk ? 'walker' : 'groomer';
  const pet = booking.petName ?? 'your pet';
  if (booking.deskGroomer && booking.status === 'needs_partner') return { title: 'Groomer assigned!', line: `${booking.deskGroomer} will groom ${pet}.` };
  switch (booking.status) {
    case 'assigned':
    case 'accepted':
      return { title: 'Partner Assigned!', line: `Your ${who} is getting ready for ${pet}.` };
    case 'partner_on_the_way':
      return { title: `Your ${who} is on the way`, line: `They are heading to you for ${pet}.` };
    case 'arrived':
      return { title: `Your ${who} has arrived`, line: `Share the start code so they can begin with ${pet}.` };
    case 'in_progress':
      return { title: walk ? 'Walk in progress' : 'Grooming in progress', line: `Your ${who} is with ${pet} now.` };
    case 'completed':
      return { title: walk ? 'Walk finished' : 'Grooming finished', line: `${pet}'s ${walk ? 'walk' : 'grooming'} is complete.` };
    case 'cancelled':
      return { title: 'Booking cancelled', line: `The booking for ${pet} was cancelled.` };
    case 'refunded':
      return { title: 'Booking refunded', line: `The booking for ${pet} was cancelled and refunded.` };
    case 'expired':
      return { title: 'Booking expired', line: `No ${who} took this booking for ${pet} in time.` };
    default:
      return { title: 'Your booking', line: `Open the booking details to see where ${pet}'s booking is.` };
  }
}

export default function BookingConfirmedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [partnerLoc, setPartnerLoc] = useState<{ lat: number; lng: number; heading?: number; timestamp: string } | null>(null);
  const [socketEta, setSocketEta] = useState<number | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const load = useCallback(() => {
    if (!id) return Promise.resolve();
    setFailed(false);
    return wagApi.bookings.get(id).then(setBooking).catch(() => setFailed(true));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Poll as a fallback while waiting for assignment or while the partner is on the job, in case the realtime
  // connection drops — this is what actually surfaces "partner found" without the customer needing to manually refresh.
  useEffect(() => {
    if (!id || !booking) return;
    const every = WAITING_STATUSES.has(booking.status) ? 4000 : TRACKING_STATUSES.has(booking.status) ? 15000 : 0;
    if (!every) return;
    const poll = setInterval(() => {
      wagApi.bookings.get(id).then(setBooking).catch(() => {});
    }, every);
    return () => clearInterval(poll);
  }, [id, booking?.status]);

  useEffect(() => {
    if (!id) return;
    wagApi.realtime.connect();
    wagApi.realtime.joinBooking(id);
    const offStatus = wagApi.realtime.on('booking:status_changed', (payload: any) => {
      if (payload.bookingId !== id) return;
      setBooking((prev: any) => (prev ? {
        ...prev,
        status: payload.status,
        partnerId: payload.partnerId ?? prev.partnerId,
        endOtp: payload.endOtp ?? prev.endOtp,
      } : prev));
    });
    const offLocation = wagApi.realtime.on('partner:location_updated', (payload: any) => {
      if (payload.bookingId !== id) return;
      setPartnerLoc({ lat: payload.lat, lng: payload.lng, heading: payload.heading ?? undefined, timestamp: payload.timestamp });
      setSocketEta(typeof payload.etaSeconds === 'number' ? payload.etaSeconds : null);
    });
    return () => {
      offStatus();
      offLocation();
      wagApi.realtime.disconnect();
    };
  }, [id]);

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.2, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim]);

  const handleShare = async () => {
    if (!booking) return;
    const text = `I've booked ${booking.type === 'grooming' ? 'a grooming session' : 'a dog walk'} for ${booking.petName} via Wag & Tails!`;
    await Share.share({ message: text });
  };

  // Opens Support with a new ticket already started for this booking (its short id is in the subject).
  const contactSupport = () => router.push({ pathname: '/support', params: { bookingId: id! } } as any);

  // A walk nobody has accepted yet is still only a request.
  const isRequest = booking?.type === 'walking' && booking?.status === 'searching_partner';
  const cancelLabel = isRequest ? 'Cancel request' : 'Cancel booking';
  const handleCancel = () => {
    Alert.alert(cancelLabel, isRequest ? 'We will stop looking for a walker.' : 'Nobody has accepted yet, so cancelling is free. Cancel this booking?', [
      { text: isRequest ? 'Keep looking' : 'No', style: 'cancel' },
      {
        text: 'Yes, cancel', style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await wagApi.bookings.cancel(id!, 'Cancelled right after booking');
          } catch (err: any) {
            Alert.alert('Could not cancel', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
          }
          await load();
          setCancelling(false);
        },
      },
    ]);
  };

  const isWaiting = booking && WAITING_STATUSES.has(booking.status) && !booking.deskGroomer;
  const isTracking = booking && TRACKING_STATUSES.has(booking.status);
  // The partner is still driving to the door: draw the road and show the ETA. After arrival neither applies.
  const heading = !!booking && ['assigned', 'accepted', 'partner_on_the_way'].includes(booking.status);
  const liveRoute = useLiveRoute(id, heading, partnerLoc ? { lat: partnerLoc.lat, lng: partnerLoc.lng } : null, heading ? socketEta : null);

  // Nothing is claimed about the booking until the server has answered.
  if (!booking) {
    return <PageState failed={failed} onRetry={load} onBack={goHome} what="your booking" />;
  }

  const ended = ENDED_STATUSES.has(booking.status);
  const who = booking.type === 'walking' ? 'walker' : 'groomer';
  const headline = headlineFor(booking);

  // A walk booked for later is not being searched yet: walkers are alerted shortly before the walk.
  const bookedForLater = booking.type === 'walking' && booking.status === 'confirmed';
  const walkTime = booking.scheduledAt
    ? new Date(booking.scheduledAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : '';

  if (isWaiting) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.waitingContainer}>
          <Animated.View style={[styles.pulseRing, { transform: [{ scale: pulseAnim }] }]}>
            <View style={styles.innerCircle}>
              <Icon name="paw" size={44} color={colors.white} />
            </View>
          </Animated.View>
          <Text style={styles.headline}>{bookedForLater ? 'Walk booked' : 'Fetching your partner…'}</Text>
          <Text style={styles.sub}>
            {bookedForLater
              ? `${walkTime ? `Booked for ${walkTime}. ` : ''}We will alert walkers about 30 minutes before, and tell you as soon as one accepts.`
              : booking?.type === 'walking'
                ? 'We\'ve notified walkers near you. This usually takes a couple of minutes.'
                : (booking as any)?.dispatch?.mode === 'specific' && (booking as any)?.dispatch?.requestedPartnerName
                  ? `We've sent your request to ${(booking as any).dispatch.requestedPartnerName}. If they can't take it, we'll ask other groomers near you.`
                  : 'We\'ve notified groomers near you. This usually takes a couple of minutes.'}
          </Text>
          <TouchableOpacity style={styles.supportBtn} onPress={contactSupport} accessibilityRole="button" accessibilityLabel="Contact support about this booking">
            <Icon name="help" size={17} color={colors.brandBrown} />
            <Text style={styles.supportText}>Need help? Contact support</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => goHome()} accessibilityRole="button" style={{ marginTop: spacing[3] }}>
            <Text style={styles.homeLink}>Back to Home</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleCancel} disabled={cancelling} accessibilityRole="button" style={{ marginTop: spacing[3] }}>
            <Text style={styles.cancelLink}>{cancelling ? 'Cancelling…' : cancelLabel}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Success animation */}
        <Pop key={`badge-${booking.status}`} style={[styles.successCircle, ended && styles.endedCircle]}>
          <Icon name={ended ? 'close' : 'check'} size={40} color={ended ? colors.error : colors.success} />
        </Pop>

        <Appear key={`text-${booking.status}`} order={2} style={{ alignItems: 'center' }}>
          <Text style={styles.headline}>{headline.title}</Text>
          <Text style={styles.sub}>{headline.line}</Text>
        </Appear>

        {isTracking && booking?.startOtp && (
          <CodeTile kind="start" code={booking.startOtp} hint={booking.status === 'arrived' ? `Your ${who} needs this to start` : `Share this with your ${who} when they arrive`} />
        )}

        {/* End code — appears the moment the groomer verifies the start
            code and begins the session. Walking bookings gate this behind
            the planned duration instead, on their own live-tracking screen,
            so it's deliberately excluded here. */}
        {booking?.status === 'in_progress' && booking?.type !== 'walking' && booking?.endOtp && (
          <CodeTile kind="end" code={booking.endOtp} hint="Share this with your groomer once the session is done" />
        )}

        {isTracking && (
          partnerLoc || booking?.address ? (
            <View style={{ width: '100%', marginBottom: spacing[4] }}>
              <LiveMapView
                partner={partnerLoc ? { lat: partnerLoc.lat, lng: partnerLoc.lng, heading: partnerLoc.heading, label: who === 'walker' ? 'Walker' : 'Groomer' } : null}
                route={liveRoute.route}
                etaSeconds={heading ? liveRoute.etaSeconds : null}
                destination={booking?.address ? { lat: booking.address.lat, lng: booking.address.lng, label: 'You' } : null}
              />
            </View>
          ) : (
            <View style={styles.trackingCard}>
              <Icon name="pin" size={32} color={colors.textDisabled} />
              <Text style={styles.trackingText}>Live location will appear here once your {who} heads out</Text>
            </View>
          )
        )}

        {booking && (
          <View style={styles.receipt}>
            <ReceiptRow label="Booking ID" value={`#${booking.id.slice(-8).toUpperCase()}`} />
            <ReceiptRow label="Service" value={booking.type === 'grooming' ? `Grooming — ${booking.packageName}` : `Dog Walk — ${booking.durationMinutes} min`} />
            {booking.scheduledAt && (
              <ReceiptRow label="Scheduled" value={format(new Date(booking.scheduledAt), 'EEE, d MMM yyyy · h:mm a')} />
            )}
            <ReceiptRow label="Address" value={booking.addressLine} />
            <ReceiptRow label="Total" value={`${inr(booking.total)}`} bold />
            <ReceiptRow label="Payment" value={paymentLabel(booking.paymentMethod)} />
          </View>
        )}

        <View style={styles.actions}>
          {isTracking && booking?.type === 'walking' && (
            <Button
              onPress={() => router.push({ pathname: '/booking/walking/live', params: { id: id! } } as any)}
              fullWidth
              leftIcon={<Icon name="route" size={16} color={colors.white} />}
              style={{ marginBottom: spacing[3] }}
            >
              Track Live
            </Button>
          )}
          <Button
            onPress={() => router.push({ pathname: '/booking/[id]', params: { id: id! } })}
            fullWidth
            style={{ marginBottom: spacing[3] }}
          >
            View Booking Details
          </Button>
          {!ended && (
            <Button
              variant="outline"
              onPress={handleShare}
              fullWidth
              style={{ marginBottom: spacing[3] }}
            >
              Share Booking
            </Button>
          )}
          <Button
            variant="outline"
            onPress={contactSupport}
            fullWidth
            leftIcon={<Icon name="help" size={16} color={colors.brandBrown} />}
            style={{ marginBottom: spacing[3] }}
          >
            Need help? Contact support
          </Button>
          <TouchableOpacity onPress={() => goHome()}>
            <Text style={styles.homeLink}>Back to Home</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ReceiptRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptLabel}>{label}</Text>
      <Text style={[styles.receiptValue, bold && styles.receiptBold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { flexGrow: 1, paddingHorizontal: spacing[6], paddingTop: spacing[10], paddingBottom: spacing[8], alignItems: 'center' },
  supportBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], marginTop: spacing[6], paddingVertical: spacing[3], paddingHorizontal: spacing[5], borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.borderMedium, backgroundColor: colors.white },
  supportText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '800', color: colors.brandBrown },
  waitingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[8] },
  pulseRing: { width: 160, height: 160, borderRadius: 80, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[6] },
  innerCircle: { width: 116, height: 116, borderRadius: 58, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  successCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.successLight, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[5] },
  successEmoji: { fontSize: 48 },
  endedCircle: { backgroundColor: colors.errorLight },
  cancelLink: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '700', color: colors.error, textAlign: 'center', paddingVertical: spacing[2] },
  headline: { fontFamily: 'Inter', fontSize: typography.fontSize['3xl'], fontWeight: '800', color: colors.textPrimary, textAlign: 'center', marginBottom: spacing[2] },
  sub: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginBottom: spacing[6] },
  trackingCard: { width: '100%', backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], alignItems: 'center', borderWidth: 1, borderColor: colors.borderLight, marginBottom: spacing[4] },
  trackingText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: spacing[2], textAlign: 'center' },
  trackingSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 4 },
  receipt: { width: '100%', backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], borderWidth: 1, borderColor: colors.borderLight, marginBottom: spacing[6] },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  receiptLabel: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted },
  receiptValue: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textPrimary, fontWeight: '500', maxWidth: '60%', textAlign: 'right' },
  receiptBold: { fontWeight: '800', color: colors.brandBrown, fontSize: typography.fontSize.base },
  actions: { width: '100%' },
  homeLink: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing[2] },
});
