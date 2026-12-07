import React, { useCallback, useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet, TouchableWithoutFeedback, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { colors } from '@wag/design-tokens';

export const WHEEL_ITEM_H = 62;
const ROWS = 3; // rows in view; the middle one is the chosen one

interface Props {
  items: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  width?: number;
  label: string;
}

/**
 * A vertical "alarm clock" drum. Flick or drag and it snaps row by row. Every row is driven by the scroll position
 * (on the phone's UI thread, so it stays smooth): rows tilt away like the side of a barrel, shrink and fade as they
 * leave the middle, and the row in the middle swells to full size. A frosted pane sits behind the chosen row.
 * Tapping a row glides to it. Built on a plain ScrollView, no extra libraries, so it works in every build.
 */
export function WheelPicker({ items, selectedIndex, onChange, width = 84, label }: Props) {
  const ref = useRef<any>(null);
  const scrollY = useRef(new Animated.Value(selectedIndex * WHEEL_ITEM_H)).current;
  const placed = useRef(false);

  const scrollToIndex = useCallback((i: number, animated: boolean) => {
    ref.current?.scrollTo({ y: i * WHEEL_ITEM_H, animated });
  }, []);

  // Put the drum on the chosen row on first show, and glide to it when the value changes from outside (like switching
  // between Start and Finish) or the list gets shorter.
  useEffect(() => {
    const t = setTimeout(() => { scrollToIndex(selectedIndex, placed.current); placed.current = true; }, 0);
    return () => clearTimeout(t);
  }, [selectedIndex, items.length, scrollToIndex]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(y / WHEEL_ITEM_H)));
    if (idx !== selectedIndex) onChange(idx);
  };

  return (
    <View
      style={[styles.wheel, { width }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label}, ${items[selectedIndex] ?? ''}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const next = selectedIndex + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (next >= 0 && next < items.length) onChange(next);
      }}
    >
      {/* Frosted pane behind the chosen row. */}
      <View pointerEvents="none" style={styles.pane}>
        <View style={styles.paneShine} />
      </View>

      <Animated.ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ITEM_H}
        snapToAlignment="start"
        decelerationRate="fast"
        nestedScrollEnabled
        overScrollMode="never"
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        onLayout={() => scrollToIndex(selectedIndex, false)}
        onMomentumScrollEnd={settle}
        // A slow drag that lets go without a flick has no momentum phase.
        onScrollEndDrag={(e) => { if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle(e); }}
        contentContainerStyle={{ paddingVertical: WHEEL_ITEM_H * Math.floor(ROWS / 2) }}
      >
        {items.map((text, i) => {
          const at = (k: number) => (i + k) * WHEEL_ITEM_H;
          const input = [at(-2), at(-1), at(0), at(1), at(2)];
          return (
            <TouchableWithoutFeedback key={`${text}-${i}`} onPress={() => { scrollToIndex(i, true); if (i !== selectedIndex) onChange(i); }}>
              <Animated.View
                style={[
                  styles.item,
                  {
                    opacity: scrollY.interpolate({ inputRange: input, outputRange: [0, 0.38, 1, 0.38, 0], extrapolate: 'clamp' }),
                    transform: [
                      { perspective: 520 },
                      { rotateX: scrollY.interpolate({ inputRange: input, outputRange: ['62deg', '38deg', '0deg', '-38deg', '-62deg'], extrapolate: 'clamp' }) },
                      { scale: scrollY.interpolate({ inputRange: input, outputRange: [0.62, 0.8, 1.12, 0.8, 0.62], extrapolate: 'clamp' }) },
                    ],
                  },
                ]}
              >
                <Text style={styles.text}>{text}</Text>
              </Animated.View>
            </TouchableWithoutFeedback>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { height: WHEEL_ITEM_H * ROWS, overflow: 'hidden' },
  // The glass: a see-through white pane with a bright edge and a soft shadow, like frosted glass over the colour behind it.
  pane: {
    position: 'absolute', left: 2, right: 2, top: WHEEL_ITEM_H * Math.floor(ROWS / 2) + 3, height: WHEEL_ITEM_H - 6,
    borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.95)', overflow: 'hidden',
  },
  // A lighter top half gives the pane the curved-glass look. (No shadow: Android draws one through see-through panes.)
  paneShine: { position: 'absolute', left: 0, right: 0, top: 0, height: '48%', backgroundColor: 'rgba(255,255,255,0.28)' },
  item: { height: WHEEL_ITEM_H, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800', color: colors.textPrimary },
});
