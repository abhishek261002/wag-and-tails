import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking, Alert, Image } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LiveMapView, Icon, useElapsedSeconds, Button, PageState } from '@wag/ui-mobile';
import type { WalkTrack } from '@wag/api-client';
import { colors, spacing } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../../src/lib/api';
import { CodeTile } from '../../../src/components/CodeTile';
import { goBack } from '../../../src/lib/nav';

/** Over without the walk happening. */
const ENDED_STATUSES = new Set(['cancelled', 'refunded', 'expired']);
/** The walker is on the map: heading over, at the door, or walking. */
const LIVE = new Set(['partner_on_the_way', 'arrived', 'in_progress']);
/** A new position this close to the last one is GPS wobble, not walking (the server uses the same rule). */
const MIN_STEP_M = 4;

function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
const km = (m: number) => (m / 1000).toFixed(2);

export default function LiveWalkScreen() {
  const { id: bookingId } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  const [partnerLoc, setPartnerLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  // The walk's path and length: loaded from the server, then grown by each live position.
  const [trail, setTrail] = useState<{ lat: number; lng: number }[]>([]);
  const [walked, setWalked] = useState(0);
  const statusRef = useRef<string | null>(null);
  const elapsed = useElapsedSeconds(booking?.sessionStartedAt, booking?.status === 'in_progress');

  const load = useCallback(() => {
    setFailed(false);
    return wagApi.bookings.get(bookingId!).then(setBooking).catch(() => setFailed(true));
  }, [bookingId]);

  const loadTrack = useCallback(() => {
    return wagApi.bookings.getWalkTrack(bookingId!).then((t: WalkTrack) => {
      setTrail(t.points.map((p) => ({ lat: p.lat, lng: p.lng })));
      setWalked(t.distanceMeters);
      // The walker's latest position (or the end of the path): this keeps the marker right even if live updates are missed.
      const last = t.points[t.points.length - 1];
      const here = t.current ?? last;
      if (here) setPartnerLoc({ lat: here.lat, lng: here.lng });
    }).catch(() => { /* the map waits for the next live position */ });
  }, [bookingId]);

  useEffect(() => {
    load();
    loadTrack();
    // Fallbacks in case the live connection drops: the realtime events below are what drive the screen.
    const poll = setInterval(() => { wagApi.bookings.get(bookingId!).then(setBooking).catch(() => {}); }, 5000);
    const trackPoll = setInterval(() => { if (statusRef.current === 'in_progress' || statusRef.current === 'partner_on_the_way' || statusRef.current === 'arrived') loadTrack(); }, 8000);
    return () => { clearInterval(poll); clearInterval(trackPoll); };
  }, [bookingId, load, loadTrack]);
  useEffect(() => { statusRef.current = booking?.status ?? null; }, [booking?.status]);

  // A finished walk opens its booking page (photos, rating), once, and not if this screen was left in the meantime.
  const finished = booking?.status === 'completed';
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(() => router.replace({ pathname: '/booking/[id]', params: { id: bookingId! } } as any), 1200);
    return () => clearTimeout(t);
  }, [finished, bookingId]);

  // The walk has just started: the path begins now.
  useEffect(() => { if (booking?.status === 'in_progress') loadTrack(); }, [booking?.status, loadTrack]);

  useEffect(() => {
    if (!bookingId) return;
    wagApi.realtime.connect();
    wagApi.realtime.joinBooking(bookingId);
    const offStatus = wagApi.realtime.on('booking:status_changed', (payload: any) => {
      if (payload.bookingId !== bookingId) return;
      setBooking((prev: any) => (prev ? { ...prev, status: payload.status, endOtp: payload.endOtp ?? prev.endOtp, sessionStartedAt: payload.sessionStartedAt ?? prev.sessionStartedAt } : prev));
    });
    const offLocation = wagApi.realtime.on('partner:location_updated', (payload: any) => {
      if (payload.bookingId !== bookingId) return;
      const here = { lat: payload.lat, lng: payload.lng };
      setPartnerLoc(here);
      setEtaSeconds(typeof payload.etaSeconds === 'number' ? payload.etaSeconds : null);
      if (typeof payload.walkedMeters === 'number') {
        setWalked(payload.walkedMeters);
        setTrail((cur) => (cur.length === 0 || meters(cur[cur.length - 1]!, here) >= MIN_STEP_M ? [...cur, here] : cur));
      }
    });
    return () => { offStatus(); offLocation(); wagApi.realtime.disconnect(); };
  }, [bookingId]);

  // Nothing is said about the walk until the server has answered.
  if (!booking) return <PageState failed={failed} onRetry={load} onBack={() => goBack()} what="your walk" />;

  const status: string = booking.status;
  const ended = ENDED_STATUSES.has(status);
  const walking = status === 'in_progress';
  const petName: string = booking.petName ?? booking.pet?.name ?? 'Your dog';
  const minutes: number = booking.durationMinutes ?? 30;
  const durationSeconds = minutes * 60;
  // The end code stays hidden until the planned time is up, as on the walker's own screen.
  const timerDone = elapsed >= durationSeconds;
  const progress = walking ? Math.min(1, elapsed / durationSeconds) : status === 'completed' ? 1 : 0;
  const leftMin = Math.max(0, Math.ceil((durationSeconds - elapsed) / 60));
  const profile = booking.partner?.user?.profile;
  const partnerName = profile ? `${profile.firstName} ${profile.lastName}` : 'Your walker';
  const firstName = profile?.firstName ?? 'your walker';
  const partnerPhone: string | undefined = booking.partner?.user?.phone ?? undefined;
  const partnerPhoto = resolveMediaUrl(profile?.avatarUrl);
  const petPhoto = resolveMediaUrl(booking.pet?.avatarUrl);
  const callWalker = () => {
    if (!partnerPhone) return;
    Linking.openURL(`tel:${partnerPhone}`).catch(() => Alert.alert('Call your walker', partnerPhone));
  };
  const home = booking.address?.lat != null ? { lat: booking.address.lat, lng: booking.address.lng, label: 'Home' } : null;

  const SUB: Record<string, string> = {
    pending_payment: 'Waiting for your payment',
    confirmed: 'Looking for a walker…',
    needs_partner: 'Looking for a walker…',
    searching_partner: 'Looking for a walker…',
    assigned: `${firstName} accepted, getting ready`,
    accepted: `${firstName} accepted, getting ready`,
    partner_on_the_way: `${firstName} is heading to you`,
    arrived: `${firstName} is at your door`,
    in_progress: `${minutes} minute walk with ${firstName}`,
    completed: 'Walk finished',
    cancelled: 'This walk was cancelled',
    refunded: 'This walk was cancelled and refunded',
    expired: 'This walk expired before a walker took it',
  };
  const PILL: Record<string, string> = { partner_on_the_way: 'On the way', arrived: 'Arrived', in_progress: 'Live', completed: 'Done' };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.top}>
        <TouchableOpacity style={styles.back} onPress={() => goBack()} accessibilityRole="button" accessibilityLabel="Go back">
          <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={18} color={colors.textPrimary} /></View>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{petName}’s walk</Text>
          <Text style={styles.sub} numberOfLines={1}>{SUB[status] ?? status.replace(/_/g, ' ')}</Text>
        </View>
        {PILL[status] && (
          <View style={[styles.pill, status !== 'in_progress' && styles.pillQuiet]}>
            {status === 'in_progress' && <View style={styles.pillDot} />}
            <Text style={[styles.pillText, status !== 'in_progress' && styles.pillQuietText]}>{PILL[status]}</Text>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {ended ? (
          <Button onPress={() => router.replace({ pathname: '/booking/[id]', params: { id: bookingId! } } as any)} variant="outline" fullWidth>
            View booking details
          </Button>
        ) : (
          <>
            {/* The real map: while walking, the path walked so far and where the dog is now; before, the walker heading over. */}
            {(partnerLoc || home) && (LIVE.has(status) || trail.length > 0) ? (
              <View>
                <LiveMapView
                  height={340}
                  partner={partnerLoc ? { ...partnerLoc, label: walking ? petName : partnerName } : null}
                  destination={walking ? null : home}
                  etaSeconds={walking ? null : etaSeconds}
                  trail={walking || status === 'completed' ? trail : null}
                  partnerPhotoUrl={walking ? petPhoto ?? null : null}
                />
                {walking && (
                  <View style={styles.soFar} accessibilityLabel={`${km(walked)} kilometres so far`}>
                    <Icon name="route" size={20} color={colors.textPrimary} />
                    <Text style={styles.soFarText}>{km(walked)} km so far</Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.mapPlaceholder}>
                <Icon name="nav" size={44} color={colors.textDisabled} />
                <Text style={styles.mapText}>{booking.partner ? 'Waiting for location…' : 'Finding a walker…'}</Text>
                <Text style={styles.mapSub}>{booking.partner ? `The map goes live once ${firstName} starts moving` : 'We will tell you as soon as someone accepts'}</Text>
              </View>
            )}

            {/* The customer reads this out to the walker at the door; it starts the walk. */}
            {(status === 'partner_on_the_way' || status === 'arrived') && booking.startOtp && (
              <View style={styles.gap}><CodeTile kind="start" code={booking.startOtp} hint={`Share this with ${firstName} when they arrive`} /></View>
            )}

            {walking && (
              <View style={styles.stats}>
                <Stat value={clock(elapsed)} label="Elapsed" />
                <Stat value={km(walked)} label="KM" divider />
                <Stat value={timerDone ? 'Done' : `${leftMin}m`} label="Left" divider />
              </View>
            )}

            {/* Held back until the planned time is up, though the server makes it the moment the walk starts. */}
            {walking && timerDone && booking.endOtp && (
              <View style={styles.gap}><CodeTile kind="end" code={booking.endOtp} hint={`Share this with ${firstName} to finish the walk`} /></View>
            )}

            {!!booking.partner && (
              <View style={styles.walker}>
                {partnerPhoto
                  ? <Image source={{ uri: partnerPhoto }} style={styles.walkerPhoto} />
                  : <View style={styles.walkerAvatar}><Text style={styles.walkerInitial}>{partnerName.charAt(0)}</Text></View>}
                <View style={{ flex: 1 }}>
                  <Text style={styles.walkerName} numberOfLines={1}>{partnerName}</Text>
                  <View style={styles.ratingRow}>
                    <Icon name="star" size={13} color={colors.marigold} variant="fill" />
                    <Text style={styles.rating}>
                      <Text style={styles.ratingBold}>{(booking.partner.reviewCount ?? 0) > 0 ? Number(booking.partner.rating).toFixed(1) : 'New'}</Text> · {booking.partner.completedJobs ?? 0} walks
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.round}
                  onPress={() => router.push({ pathname: '/messaging/[bookingId]', params: { bookingId: bookingId! } } as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Message walker"
                >
                  <Icon name="chat" size={20} color={colors.brandBrown} />
                </TouchableOpacity>
                {!!partnerPhone && (
                  <TouchableOpacity style={styles.round} onPress={callWalker} accessibilityRole="button" accessibilityLabel="Call walker">
                    <Icon name="phone" size={20} color={colors.brandBrown} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {walking && (
              <>
                <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} /></View>
                <Text style={styles.progressText}>{Math.round(progress * 100)}% of the {minutes} minute walk</Text>
              </>
            )}

            {booking.petCareNotes && (
              <View style={styles.careNote}>
                <View style={styles.careNoteTitleRow}>
                  <Icon name="doc" size={13} color={colors.warning} />
                  <Text style={styles.careNoteTitle}>{firstName === 'your walker' ? 'Your walker' : firstName} can see your pet's care notes</Text>
                </View>
                <Text style={styles.careNoteText} numberOfLines={2}>{booking.petCareNotes}</Text>
              </View>
            )}

            <View style={styles.actions}>
              <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace('/(tabs)' as any)} accessibilityRole="button">
                <Text style={styles.homeText}>Back to home</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.helpBtn}
                onPress={() => router.push({ pathname: '/support', params: { bookingId: bookingId! } } as any)}
                accessibilityRole="button"
                accessibilityLabel="Report a problem with this walk"
              >
                <Icon name="alert" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ value, label, divider }: { value: string; label: string; divider?: boolean }) {
  return (
    <View style={[styles.stat, divider && styles.statDivider]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[4] },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.marigold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFD9BD' },
  pillText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', color: colors.white },
  pillQuiet: { backgroundColor: colors.biscuitLight },
  pillQuietText: { color: colors.brandBrown },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[10] },
  soFar: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white, borderRadius: 999, paddingVertical: 9, paddingLeft: 12, paddingRight: 16, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  soFarText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  mapPlaceholder: { height: 240, backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[5] },
  mapText: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing[2] },
  mapSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 4, textAlign: 'center' },
  gap: { marginTop: spacing[4] },
  stats: { flexDirection: 'row', backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.borderLight, marginTop: spacing[4] },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: colors.borderLight },
  statValue: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800', color: colors.textPrimary },
  statLabel: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textMuted, marginTop: 3 },
  walker: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4], marginTop: spacing[4] },
  walkerPhoto: { width: 56, height: 56, borderRadius: 28 },
  walkerAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  walkerInitial: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800', color: colors.white },
  walkerName: { fontFamily: 'Inter', fontSize: 16.5, fontWeight: '800', color: colors.textPrimary },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  rating: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textMuted },
  ratingBold: { fontWeight: '800', color: colors.textPrimary },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.biscuitLighter, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#EDE1D4', overflow: 'hidden', marginTop: 22 },
  fill: { height: '100%', backgroundColor: colors.marigold },
  progressText: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textMuted, textAlign: 'center', marginTop: spacing[2] },
  careNote: { backgroundColor: colors.warningLight, borderRadius: 20, padding: spacing[4], marginTop: spacing[4] },
  careNoteTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  careNoteTitle: { fontFamily: 'Inter', fontSize: 12, fontWeight: '800', color: colors.warning },
  careNoteText: { fontFamily: 'Inter', fontSize: 13, color: colors.warning },
  actions: { flexDirection: 'row', gap: 10, marginTop: 26 },
  homeBtn: { flex: 1, height: 56, borderRadius: 18, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  homeText: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  helpBtn: { width: 64, height: 56, borderRadius: 18, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
