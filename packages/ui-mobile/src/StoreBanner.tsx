import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, ScrollView, StyleSheet, AccessibilityInfo, useWindowDimensions } from 'react-native';
import { colors, spacing, radii } from '@wag/design-tokens';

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
 * swiped. It stays still for people who turned animations off on their phone.
 */
export function StoreBanner({ slides }: { slides: StoreSlide[] }) {
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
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
    if (count < 2 || held || still) return;
    const t = setTimeout(() => scroller.current?.scrollTo({ x: ((at + 1) % count) * width, animated: true }), SLIDE_MS);
    return () => clearTimeout(t);
  }, [at, count, held, still, width]);

  if (!count) return null;
  const release = () => setHeld(false);
  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = Math.round(e.nativeEvent.contentOffset.x / width);
          if (next !== index && next >= 0 && next < count) setIndex(next);
        }}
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
                {!!s.imageUrl && <View style={styles.photo}><Image source={{ uri: s.imageUrl }} style={styles.fill} resizeMode="contain" /></View>}
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
      {count > 1 && (
        <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {slides.map((s, i) => <View key={s.key} style={[styles.dot, i === at && styles.dotOn]} />)}
        </View>
      )}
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
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.biscuit },
  dotOn: { width: 22, backgroundColor: colors.marigold },
});
