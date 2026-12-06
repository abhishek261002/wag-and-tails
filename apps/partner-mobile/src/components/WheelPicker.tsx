import React, { useCallback, useEffect, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { colors, radii } from '@wag/design-tokens';

export const WHEEL_ITEM_H = 44;
const ROWS = 5; // rows in view; the middle one is the selected one

interface Props {
  items: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  width?: number;
  label: string;
}

/**
 * A vertical "alarm clock" wheel: flick or drag, it snaps to a row and the row in the middle band is the value.
 * Built on a plain ScrollView (no extra libraries), so it works in every build.
 */
export function WheelPicker({ items, selectedIndex, onChange, width = 84, label }: Props) {
  const ref = useRef<ScrollView>(null);
  const lastY = useRef(0);

  const scrollToIndex = useCallback((i: number) => {
    lastY.current = i * WHEEL_ITEM_H;
    ref.current?.scrollTo({ y: i * WHEEL_ITEM_H, animated: false });
  }, []);

  // Put the wheel on the selected row on first show, and whenever the value or the list changes from outside.
  useEffect(() => {
    const t = setTimeout(() => scrollToIndex(selectedIndex), 0);
    return () => clearTimeout(t);
  }, [selectedIndex, items.length, scrollToIndex]);

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    lastY.current = y;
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
      <View pointerEvents="none" style={styles.band} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ITEM_H}
        snapToAlignment="start"
        decelerationRate="fast"
        nestedScrollEnabled
        scrollEventThrottle={16}
        onLayout={() => scrollToIndex(selectedIndex)}
        onMomentumScrollEnd={settle}
        // A slow drag that lets go without a flick has no momentum phase.
        onScrollEndDrag={(e) => { if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle(e); }}
        contentContainerStyle={{ paddingVertical: WHEEL_ITEM_H * Math.floor(ROWS / 2) }}
      >
        {items.map((text, i) => (
          <View key={`${text}-${i}`} style={styles.item}>
            <Text style={[styles.text, i === selectedIndex && styles.textSelected]}>{text}</Text>
          </View>
        ))}
      </ScrollView>
      <View pointerEvents="none" style={[styles.fade, styles.fadeTop]} />
      <View pointerEvents="none" style={[styles.fade, styles.fadeBottom]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { height: WHEEL_ITEM_H * ROWS, overflow: 'hidden' },
  band: {
    position: 'absolute', left: 0, right: 0, top: WHEEL_ITEM_H * Math.floor(ROWS / 2), height: WHEEL_ITEM_H,
    backgroundColor: colors.biscuitLight, borderRadius: radii.lg,
  },
  item: { height: WHEEL_ITEM_H, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: 'Inter', fontSize: 18, fontWeight: '600', color: colors.textMuted },
  textSelected: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
  fade: { position: 'absolute', left: 0, right: 0, height: WHEEL_ITEM_H * 1.6, backgroundColor: 'rgba(255,255,255,0.72)' },
  fadeTop: { top: 0 },
  fadeBottom: { bottom: 0 },
});
