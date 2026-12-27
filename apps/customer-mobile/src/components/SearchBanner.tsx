import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Easing } from 'react-native';
import { router, usePathname, useGlobalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { useActiveSearchStore } from '../store/activeSearch.store';
import { reduceMotion } from '../hooks/useReduceMotion';

// After this long the banner says the search is taking longer than usual. The server keeps searching until a walker
// accepts or the customer cancels, so the banner never claims there is nobody.
const SLOW_AFTER_MS = 45000;
/** Backs up the live connection, which other screens close when they are left. */
const CHECK_EVERY_MS = 10000;
/** How far below its place the banner waits: just off the bottom of the screen, whatever the phone's own bar takes. */
const AWAY = 220;
/** It comes in once the page that started or uncovered it has finished moving. */
const ENTER_AFTER_MS = 400;
const TAKEN = new Set(['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress']);
const OVER = new Set(['completed', 'cancelled', 'refunded', 'expired']);

// A persistent, non-blocking banner mounted once in the root layout. While a
// walk request is out for dispatch, this floats above whatever screen the
// customer is actually using instead of a full-screen loader — see
// activeSearch.store.ts.
export function SearchBanner() {
  const { bookingId, petName, phase, partnerName, markFound, markSlow, dismiss } = useActiveSearchStore();
  const insets = useSafeAreaInsets();
  const waiting = phase !== 'found';
  // Not on the screen it leads to, which already shows this search and its cancel button.
  const path = usePathname();
  const { id: openId } = useGlobalSearchParams<{ id?: string }>();
  const onItsScreen = !!bookingId && openId === bookingId && path.startsWith('/booking/');
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!bookingId) return;
    const t = setTimeout(() => markSlow(), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [bookingId, markSlow]);

  useEffect(() => {
    if (!bookingId || !waiting) return;

    wagApi.realtime.connect();
    wagApi.realtime.joinBooking(bookingId);

    const offStatus = wagApi.realtime.on('booking:status_changed', (payload: any) => {
      if (payload.bookingId !== bookingId) return;
      if (payload.status === 'accepted') {
        markFound(payload.partnerName ?? 'Your walker');
      }
    });

    const poll = setInterval(() => {
      wagApi.bookings.get(bookingId).then((b: any) => {
        if (useActiveSearchStore.getState().bookingId !== bookingId) return;
        if (TAKEN.has(b.status)) markFound(b.partner?.user?.profile?.firstName ?? 'Your walker');
        else if (OVER.has(b.status)) dismiss();
      }).catch(() => {});
    }, CHECK_EVERY_MS);

    return () => {
      offStatus();
      wagApi.realtime.disconnect();
      clearInterval(poll);
    };
  }, [bookingId, waiting, markFound, dismiss]);

  useEffect(() => {
    if (!bookingId || !waiting || reduceMotion()) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
      Animated.timing(pulseAnim, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
  }, [bookingId, waiting, pulseAnim]);

  // Slides up when there is something to say and back down when there is not, keeping its last words on the way out.
  const wanted = !!bookingId && !onItsScreen;
  // Good news is told once: seeing the booking, or a minute of it, is enough.
  useEffect(() => {
    if (!bookingId || waiting) return;
    if (onItsScreen) { dismiss(); return; }
    const t = setTimeout(dismiss, 60_000);
    return () => clearTimeout(t);
  }, [bookingId, waiting, onItsScreen, dismiss]);
  const [mounted, setMounted] = useState(false);
  const y = useRef(new Animated.Value(AWAY)).current;
  useEffect(() => {
    if (!wanted || mounted) return;
    const t = setTimeout(() => setMounted(true), ENTER_AFTER_MS);
    return () => clearTimeout(t);
  }, [wanted, mounted]);
  useEffect(() => {
    if (!mounted) return;
    const gone = () => { y.setValue(AWAY); setMounted(false); };
    if (reduceMotion()) { if (wanted) y.setValue(0); else gone(); return; }
    Animated.timing(y, { toValue: wanted ? 0 : AWAY, duration: wanted ? 260 : 200, easing: wanted ? Easing.out(Easing.cubic) : Easing.in(Easing.quad), useNativeDriver: true })
      .start(({ finished }) => { if (finished && !wanted) gone(); });
  }, [wanted, mounted, y]);
  const last = useRef({ petName, phase, partnerName });
  if (wanted) last.current = { petName, phase, partnerName };

  if (!mounted) return null;
  const said = last.current;

  const handlePress = () => {
    if (!bookingId) return;
    if (phase === 'found') {
      const id = bookingId;
      dismiss();
      router.push({ pathname: '/booking/walking/live', params: { id } } as any);
    } else {
      // The waiting screen, which has "Cancel request".
      router.navigate({ pathname: '/booking/confirmed', params: { id: bookingId } } as any);
    }
  };

  const tone = said.phase === 'found' ? colors.success : said.phase === 'slow' ? colors.warning : colors.brandBrown;

  return (
    <Animated.View style={[styles.place, { bottom: insets.bottom + 78, transform: [{ translateY: y }] }]} pointerEvents={wanted ? 'auto' : 'none'}>
    <TouchableOpacity style={[styles.banner, { borderColor: tone }]} onPress={handlePress} activeOpacity={0.9}>
      <Animated.View style={[styles.iconBox, { backgroundColor: tone, transform: [{ scale: pulseAnim }] }]}>
        <Icon
          name={said.phase === 'found' ? 'check' : 'route'}
          size={18}
          color={colors.white}
        />
      </Animated.View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>
          {said.phase === 'found' ? 'Walker found!' : said.phase === 'slow' ? 'Still looking for a walker…' : `Finding a walker for ${said.petName ?? 'your dog'}…`}
        </Text>
        <Text style={styles.sub}>
          {said.phase === 'found' ? `${said.partnerName} accepted — tap to track` : said.phase === 'slow' ? 'Tap to see or cancel your request' : 'You can keep browsing — we\'ll let you know'}
        </Text>
      </View>
      <TouchableOpacity onPress={dismiss} accessibilityLabel="Dismiss" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Icon name="close" size={16} color={colors.textDisabled} />
      </TouchableOpacity>
    </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: spacing[4], right: spacing[4], zIndex: 1000 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.white,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    padding: spacing[3],
    shadowColor: colors.brandBrown,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  iconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
});
