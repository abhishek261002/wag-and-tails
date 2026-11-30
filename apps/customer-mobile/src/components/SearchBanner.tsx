import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { router, usePathname, useGlobalSearchParams } from 'expo-router';
import { Icon } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { useActiveSearchStore } from '../store/activeSearch.store';

// After this long the banner says the search is taking longer than usual. The server keeps searching until a walker
// accepts or the customer cancels, so the banner never claims there is nobody.
const SLOW_AFTER_MS = 45000;
/** Backs up the live connection, which other screens close when they are left. */
const CHECK_EVERY_MS = 10000;
const TAKEN = new Set(['assigned', 'accepted', 'partner_on_the_way', 'arrived', 'in_progress']);
const OVER = new Set(['completed', 'cancelled', 'refunded', 'expired']);

// A persistent, non-blocking banner mounted once in the root layout. While a
// walk request is out for dispatch, this floats above whatever screen the
// customer is actually using instead of a full-screen loader — see
// activeSearch.store.ts.
export function SearchBanner() {
  const { bookingId, petName, phase, partnerName, markFound, markSlow, dismiss } = useActiveSearchStore();
  const waiting = phase !== 'found';
  // Not on the screen it leads to, which already shows this search and its cancel button.
  const path = usePathname();
  const { id: openId } = useGlobalSearchParams<{ id?: string }>();
  const onItsScreen = path === '/booking/confirmed' && openId === bookingId;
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
      clearInterval(poll);
    };
  }, [bookingId, waiting, markFound, dismiss]);

  useEffect(() => {
    if (!waiting) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [waiting, pulseAnim]);

  if (!bookingId || (waiting && onItsScreen)) return null;

  const handlePress = () => {
    if (phase === 'found') {
      const id = bookingId;
      dismiss();
      router.push({ pathname: '/booking/walking/live', params: { id } } as any);
    } else {
      // The waiting screen, which has "Cancel request".
      router.navigate({ pathname: '/booking/confirmed', params: { id: bookingId } } as any);
    }
  };

  const tone = phase === 'found' ? colors.success : phase === 'slow' ? colors.warning : colors.brandBrown;

  return (
    <TouchableOpacity style={[styles.banner, { borderColor: tone }]} onPress={handlePress} activeOpacity={0.9}>
      <Animated.View style={[styles.iconBox, { backgroundColor: tone, transform: [{ scale: waiting ? pulseAnim : 1 }] }]}>
        <Icon
          name={phase === 'found' ? 'check' : 'route'}
          size={18}
          color={colors.white}
        />
      </Animated.View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>
          {phase === 'found' ? 'Walker found!' : phase === 'slow' ? 'Still looking for a walker…' : `Finding a walker for ${petName ?? 'your dog'}…`}
        </Text>
        <Text style={styles.sub}>
          {phase === 'found' ? `${partnerName} accepted — tap to track` : phase === 'slow' ? 'Tap to see or cancel your request' : 'You can keep browsing — we\'ll let you know'}
        </Text>
      </View>
      <TouchableOpacity onPress={dismiss} accessibilityLabel="Dismiss" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Icon name="close" size={16} color={colors.textDisabled} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: spacing[4],
    right: spacing[4],
    bottom: 78,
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
    zIndex: 1000,
  },
  iconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
});
