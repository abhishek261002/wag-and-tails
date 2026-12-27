import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, AccessibilityInfo, Animated, useWindowDimensions } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Photo } from './Photo';

const SLIDE_MS = 4500;

export interface StoreSlide {
  key: string;
  title: string;
  text: string;
  /** The pill at the bottom of the slide. */
  chip: string;
  imageUrl?: string | null;
  tone?: 'brown' | 'orange' | 'cream';
  onPress?: () => void;
}

/**
 * The banner at the top of the store. It moves to the next slide by itself, waits while a finger is on it, and can be
 * swiped. It stays still for people who turned animations off on their phone, and while `paused` (nobody can see it).
 */
export const StoreBanner = React.memo(function StoreBanner({ slides, paused = false }: { slides: StoreSlide[]; paused?: boolean }) {
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const x = useRef(new Animated.Value(0)).current;
  const [index, setIndex] = useState(0);
  const shown = useRef(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  const count = slides.length;
  const at = Math.min(index, count - 1);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  // Restarts whenever the slide changes, so a slide just swiped to is shown for its full time.
  useEffect(() => {
    if (count < 2 || held || still || paused) return;
    const t = setTimeout(() => scroller.current?.scrollTo({ x: ((at + 1) % count) * width, animated: true }), SLIDE_MS);
    return () => clearTimeout(t);
  }, [at, count, held, still, paused, width]);

  const last = useRef(count);
  last.current = count;
  const [onScroll] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
    useNativeDriver: true,
    listener: (e: any) => {
      const page = Math.round(e.nativeEvent.contentOffset.x / e.nativeEvent.layoutMeasurement.width);
      if (page === shown.current || !(page >= 0 && page < last.current)) return;
      shown.current = page;
      setIndex(page);
    },
  }));

  if (!count) return null;
  const release = () => setHeld(false);
  return (
    <View style={styles.wrap}>
      <Animated.ScrollView
        ref={scroller as any}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onTouchStart={() => setHeld(true)}
        onTouchEnd={release}
        onTouchCancel={release}
        onScrollEndDrag={release}
      >
        {slides.map((s) => {
          const tone = TONES[s.tone ?? 'brown'];
          return (
            <View key={s.key} style={{ width, paddingHorizontal: spacing[5] }}>
              <TouchableOpacity
                style={[styles.card, { backgroundColor: tone.bg }]}
                activeOpacity={0.92}
                disabled={!s.onPress}
                onPress={s.onPress}
                accessibilityRole={s.onPress ? 'button' : undefined}
                accessibilityLabel={`${s.title.replace(/\n/g, ' ')}. ${s.text} ${s.chip}`}
              >
                <View style={styles.words}>
                  <Text style={[styles.title, { color: tone.title }]}>{s.title}</Text>
                  <Text style={[styles.text, { color: tone.text }]}>{s.text}</Text>
                  <View style={[styles.chip, { backgroundColor: tone.chip }]}><Text style={[styles.chipText, { color: tone.chipText }]}>{s.chip}</Text></View>
                </View>
                {!!s.imageUrl && <View style={styles.photo}><Photo uri={s.imageUrl} style={styles.fill} fit="contain" tint={colors.white} /></View>}
              </TouchableOpacity>
            </View>
          );
        })}
      </Animated.ScrollView>
      {count > 1 && <Dots count={count} x={x} width={width} />}
    </View>
  );
});

const STEP = 13; // a dot (7) and the gap after it (6)
const WIDE = 22;

/** The long mark glides along with the slides; each dot slips underneath it to the other side as it passes. */
function Dots({ count, x, width }: { count: number; x: Animated.Value; width: number }) {
  const end = Math.max(1, count - 1);
  return (
    <View style={[styles.dots, { width: end * STEP + WIDE }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: count - 1 }, (_, i) => (
        <Animated.View
          key={i}
          style={[styles.dot, { transform: [{ translateX: x.interpolate({ inputRange: [i * width, (i + 1) * width], outputRange: [i * STEP + WIDE + 6, i * STEP], extrapolate: 'clamp' }) }] }]}
        />
      ))}
      <Animated.View style={[styles.dot, styles.dotOn, { transform: [{ translateX: x.interpolate({ inputRange: [0, end * width], outputRange: [0, end * STEP], extrapolate: 'clamp' }) }] }]} />
    </View>
  );
}

const TONES = {
  brown: { bg: colors.brandBrown, title: colors.white, text: '#EBDCCD', chip: colors.marigoldDark, chipText: colors.white },
  orange: { bg: colors.marigoldDeep, title: colors.white, text: '#FFE9D8', chip: colors.white, chipText: colors.marigoldDeep },
  cream: { bg: '#F3E3D3', title: colors.brandBrown, text: colors.textSecondary, chip: colors.brandBrown, chipText: colors.white },
};

const styles = StyleSheet.create({
  wrap: { marginTop: spacing[4] },
  card: { flex: 1, minHeight: 186, borderRadius: 24, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14, overflow: 'hidden' },
  words: { flex: 1, justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', lineHeight: 27 },
  text: { fontFamily: 'Inter', fontSize: 13.5, lineHeight: 19, marginTop: 6 },
  chip: { alignSelf: 'flex-start', marginTop: 14, borderRadius: radii.full, paddingHorizontal: 15, paddingVertical: 8 },
  chipText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700' },
  photo: { width: 122, height: 140, borderRadius: 18, backgroundColor: colors.white, overflow: 'hidden', padding: 6 },
  fill: { width: '100%', height: '100%' },
  dots: { alignSelf: 'center', height: 7, marginTop: 10 },
  dot: { position: 'absolute', left: 0, top: 0, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.biscuit },
  dotOn: { width: WIDE, backgroundColor: colors.marigold },
});
