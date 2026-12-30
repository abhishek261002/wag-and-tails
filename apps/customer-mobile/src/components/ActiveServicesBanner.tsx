import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated, AppState, Easing, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
  type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView,
} from 'react-native';
import { missedTime, MISSED_LABEL, MISSED_TEXT } from '../lib/missed';
import { router } from 'expo-router';
import { format, isToday, isTomorrow } from 'date-fns';
import { Icon, PetAvatar, Photo, useCart, inr } from '@wag/ui-mobile';
import { cart } from '../store/cart';
import { colors, spacing, radii } from '@wag/design-tokens';
import { resolveMediaUrl } from '../lib/api';
import { reduceMotion } from '../hooks/useReduceMotion';

const ROTATE_MS = 4000;
const SLIDE_SETTLE_MS = 450;
/** After a finger has been on it, it stays put a little longer. */
const AFTER_TOUCH_MS = 2500;
/** Far enough down to be out of sight behind the tab bar, shadow included. */
const AWAY = 110;

interface Props {
  services: any[];
  petPhotos: Record<string, string | null | undefined>;
}

const STATUS: Record<string, { label: string; tone: 'live' | 'work' | 'wait' }> = {
  partner_on_the_way: { label: 'On the way', tone: 'live' },
  arrived: { label: 'Arrived', tone: 'live' },
  in_progress: { label: 'In progress', tone: 'live' },
  accepted: { label: 'Partner assigned', tone: 'work' },
  assigned: { label: 'Partner assigned', tone: 'work' },
  needs_partner: { label: 'Finding a partner', tone: 'work' },
  searching_partner: { label: 'Finding a partner', tone: 'work' },
  confirmed: { label: 'Confirmed', tone: 'wait' },
};

function when(b: any): string {
  if (!b.scheduledAt) return '';
  const d = new Date(b.scheduledAt);
  if (isToday(d)) return `Today, ${format(d, 'h:mm a')}`;
  if (isTomorrow(d)) return `Tomorrow, ${format(d, 'h:mm a')}`;
  return format(d, 'EEE d MMM, h:mm a');
}

function detail(b: any): string {
  const p = b.partner?.user?.profile;
  const partner = [p?.firstName, p?.lastName].filter(Boolean).join(' ');
  switch (b.status) {
    case 'partner_on_the_way': return `${partner || 'Your partner'} is on the way`;
    case 'arrived': return `${partner || 'Your partner'} has arrived`;
    case 'in_progress': return `${partner || 'Your partner'} is with ${b.petName}`;
    case 'accepted':
    case 'assigned': return `${partner || 'A partner'} · ${when(b)}`;
    case 'needs_partner':
    case 'searching_partner': return missedTime(b) ? MISSED_TEXT : b.deskGroomer ? `${b.deskGroomer} · ${when(b)}` : 'Looking for a partner near you';
    default: return when(b);
  }
}

/**
 * A strip docked above the tab bar that lists every pending and ongoing service, and the store cart when it has
 * something in it. With more than one it scrolls by
 * itself in a loop, one service at a time (like the order tracker in a delivery app); it pauses while the customer
 * is dragging it and when the app is in the background. Tapping a service opens it.
 */
export const ActiveServicesBanner = React.memo(function ActiveServicesBanner({ services, petPhotos }: Props) {
  const screen = useWindowDimensions().width;
  // Known before the first layout, so the first card is never drawn at a wrong width.
  const [width, setWidth] = useState(screen - 2 * spacing[4] - 2);
  const scroller = useRef<ScrollView>(null);
  const paused = useRef(false);
  const touchedAt = useRef(0);
  const current = useRef(0);
  const shownId = useRef<string | null>(null);
  const placedAt = useRef(0);
  const { lines, count, subtotal } = useCart(cart);
  const photo = [...lines].reverse().find((l) => l.imageUrl)?.imageUrl ?? null;
  // The cart is one more card, after the services.
  const now = useMemo<any[]>(() => (count > 0 ? [...services, { id: 'cart', kind: 'cart', count, subtotal, photo }] : services), [services, count, subtotal, photo]);

  // It slides up from under the tab bar when there is something to show, and back down with its last cards when there is not.
  const open = now.length > 0;
  const lastItems = useRef(now);
  if (open) lastItems.current = now;
  const items = lastItems.current;
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const y = useRef(new Animated.Value(AWAY)).current;
  const scrollX = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!mounted) return;
    const gone = () => { y.setValue(AWAY); scrollX.setValue(0); shownId.current = null; current.current = 0; setMounted(false); };
    if (reduceMotion()) { if (open) y.setValue(0); else gone(); return; }
    Animated.timing(y, { toValue: open ? 0 : AWAY, duration: open ? 260 : 200, easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.quad), useNativeDriver: true })
      .start(({ finished }) => { if (finished && !open) gone(); });
  }, [open, mounted, y, scrollX]);

  const multiple = items.length > 1;
  // When the strip last moved by itself: a finger landing while it still slides settles it on the card it touched.
  const movedAt = useRef(0);

  // For a seamless loop the first card is repeated after the last; reaching the copy jumps back to the start.
  const slides = useMemo(() => (multiple ? [...items, items[0]] : items), [items, multiple]);

  const goTo = useCallback((i: number, animated = true) => {
    current.current = i;
    shownId.current = lastItems.current[i % Math.max(1, lastItems.current.length)]?.id ?? null;
    scroller.current?.scrollTo({ x: i * width, animated });
  }, [width]);

  // The list changed (a service finished, or a new one appeared): stay on the card being read, wherever it is now.
  // If that one is gone, start again from the first.
  const key = items.map((s) => s.id).join('|');
  useLayoutEffect(() => {
    const at = Math.max(0, lastItems.current.findIndex((s) => s.id === shownId.current));
    // Already in place: leave it alone, a finger may be on it.
    if (at === current.current && placedAt.current === width) shownId.current = lastItems.current[at]?.id ?? null;
    else goTo(at, false);
    placedAt.current = width;
  }, [key, goTo, width]);

  // Slides by itself, one card at a time, while nobody is touching it and the app is on screen.
  useEffect(() => {
    if (!multiple || !open) return;
    let active = AppState.currentState === 'active';
    const sub = AppState.addEventListener('change', (st) => { active = st === 'active'; });
    const t = setInterval(() => {
      if (paused.current || !active || Date.now() - touchedAt.current < AFTER_TOUCH_MS) return;
      const n = lastItems.current.length;
      movedAt.current = Date.now();
      // Still on the copy of the first card (its "arrived" event was missed): go to the real one before moving on.
      if (current.current >= n) { goTo(0, false); return; }
      goTo(current.current + 1, !reduceMotion());
    }, ROTATE_MS);
    return () => { clearInterval(t); sub.remove(); };
  }, [multiple, open, goTo]);

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    paused.current = false;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (multiple && i >= items.length) { goTo(0, false); return; }
    current.current = i;
    shownId.current = items[i]?.id ?? null;
  };

  // The dots follow the cards themselves, on the phone's drawing side, so they never lag or jump.
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);

  if (!mounted) return null;
  // The card under the finger when the touch STARTS is the one that opens: the strip turns back to it and stays there,
  // so a card sliding in never takes a tap meant for the other one, and no tap is lost.
  const hold = (i: number) => () => { if (Date.now() - movedAt.current <= SLIDE_SETTLE_MS) { movedAt.current = 0; goTo(i, !reduceMotion()); } };
  const onLayout = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; if (w > 0 && Math.abs(w - width) > 0.4) setWidth(w); };

  return (
    <Animated.View style={{ transform: [{ translateY: y }] }} pointerEvents={open ? 'auto' : 'none'}>
    <View style={styles.wrap} accessibilityLabel={`${items.length} card${items.length === 1 ? '' : 's'}: bookings and cart`}>
      <Animated.ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        scrollEnabled={multiple}
        showsHorizontalScrollIndicator={false}
        // Measured here, inside the border: the pages must be exactly as wide as the cards.
        onLayout={onLayout}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onTouchStart={() => { paused.current = true; touchedAt.current = Date.now(); }}
        onTouchEnd={() => { paused.current = false; touchedAt.current = Date.now(); }}
        onScrollBeginDrag={() => { paused.current = true; }}
        onMomentumScrollEnd={onEnd}
        onScrollEndDrag={(e) => { touchedAt.current = Date.now(); if (e.nativeEvent.velocity?.x === 0) onEnd(e); }}
      >
        {slides.map((b, i) => {
          if (b.kind === 'cart') {
            return (
              <TouchableOpacity
                key={`cart-${i}`}
                style={[styles.slide, multiple && styles.slideDots, { width }]}
                activeOpacity={0.9}
                onPressIn={hold(i)}
                onPress={() => router.push('/store/cart' as any)}
                accessibilityRole="button"
                accessibilityLabel={`Your cart, ${b.count} ${b.count === 1 ? 'item' : 'items'}, ${inr(b.subtotal)}. Open`}
              >
                <View style={styles.cartPhoto}>
                  <Photo uri={b.photo} style={styles.fill} fallback={<Icon name="bag" size={20} color={colors.brandBrown} />} />
                </View>
                <View style={styles.text}>
                  <Text style={styles.title} numberOfLines={1}>Your cart</Text>
                  <Text style={styles.sub} numberOfLines={1}>{b.count} {b.count === 1 ? 'item' : 'items'} · {inr(b.subtotal)}</Text>
                </View>
                <View style={[styles.pill, styles.pillWork]}><Text style={styles.pillText}>View cart</Text></View>
                <Icon name="chev" size={15} color={colors.textDisabled} />
              </TouchableOpacity>
            );
          }
          const st = missedTime(b) ? { label: MISSED_LABEL, tone: 'wait' as const } : (b.deskGroomer && b.status === 'needs_partner' ? { label: 'Groomer assigned', tone: 'work' as const } : STATUS[b.status]) ?? { label: String(b.status).replace(/_/g, ' '), tone: 'wait' as const };
          const service = b.type === 'grooming' ? b.packageName ?? 'Grooming' : `${b.durationMinutes ?? 30} min walk`;
          return (
            <TouchableOpacity
              key={`${b.id}-${i}`}
              style={[styles.slide, multiple && styles.slideDots, { width }]}
              activeOpacity={0.9}
              onPressIn={hold(i)}
              onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${service} for ${b.petName}, ${st.label}. Open`}
            >
              <PetAvatar species={(b as any).petSpecies} name={b.petName ?? '?'} imageUrl={resolveMediaUrl(petPhotos[b.petId] ?? null)} size={42} ringState={st.tone === 'live' ? 'active' : 'idle'} />
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={1}>{service} · {b.petName}</Text>
                <Text style={styles.sub} numberOfLines={1}>{detail(b)}</Text>
              </View>
              <View style={[styles.pill, st.tone === 'live' ? styles.pillLive : st.tone === 'work' ? styles.pillWork : styles.pillWait]}>
                <Text style={[styles.pillText, st.tone === 'wait' && styles.pillTextWait]}>{st.label}</Text>
              </View>
              <Icon name="chev" size={15} color={colors.textDisabled} />
            </TouchableOpacity>
          );
        })}
      </Animated.ScrollView>
      {multiple && <Dots n={items.length} width={width} scrollX={scrollX} />}
    </View>
    </Animated.View>
  );
});

/** Small dot, gap, and how much wider the marker is than a dot. */
const STEP = 9;
/**
 * One marker gliding over a row of small dots, driven by the strip's own position. The dots part to let it through:
 * those after it sit one step further along. Page `n` is the copy of the first card, so it looks like page 0.
 */
const Dots = React.memo(function Dots({ n, width, scrollX }: { n: number; width: number; scrollX: Animated.Value }) {
  const at = useMemo(() => {
    const inputRange = Array.from({ length: n + 1 }, (_, page) => page * width);
    const along = (place: (page: number) => number) => scrollX.interpolate({ inputRange, outputRange: inputRange.map((_, page) => place(page % n)), extrapolate: 'clamp' });
    return {
      dots: Array.from({ length: n }, (_, i) => along((page) => i * STEP + (page < i ? STEP : page === i ? STEP / 2 : 0))),
      marker: along((page) => page * STEP),
    };
  }, [n, width, scrollX]);
  return (
    <View style={styles.dots} pointerEvents="none">
      <View style={{ width: 14 + (n - 1) * STEP, height: 5 }}>
        {at.dots.map((x, i) => <Animated.View key={i} style={[styles.dot, { transform: [{ translateX: x }] }]} />)}
        <Animated.View style={[styles.dot, styles.dotOn, { transform: [{ translateX: at.marker }] }]} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: spacing[4], marginBottom: spacing[2], backgroundColor: colors.white, borderRadius: radii.xl,
    borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },
  slide: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingTop: 14, paddingBottom: 14 },
  // The same height with and without dots, so a second card arriving does not make the strip grow.
  slideDots: { paddingTop: spacing[3], paddingBottom: spacing[4] },
  text: { flex: 1, minWidth: 0 },
  cartPhoto: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.biscuitLighter, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { width: '100%', height: '100%' },
  title: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillLive: { backgroundColor: colors.marigold },
  pillWork: { backgroundColor: colors.brandBrown },
  pillWait: { backgroundColor: colors.marigoldBg },
  pillText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '800', color: colors.white },
  pillTextWait: { color: colors.marigoldDark },
  dots: { position: 'absolute', bottom: 4, left: 0, right: 0, alignItems: 'center' },
  dot: { position: 'absolute', left: 0, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.borderMedium },
  dotOn: { width: 14, backgroundColor: colors.marigold },
});
