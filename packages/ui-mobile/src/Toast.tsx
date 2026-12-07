import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon } from './Icon';

// A short confirmation at the bottom of the screen ("Working hours saved"). It replaces the phone pop-up that
// needs a tap. Call showToast() from anywhere; <ToastHost /> in the root layout draws it, so it stays on screen
// while the app goes back to the previous page.
type Listener = (message: string) => void;
let listener: Listener | null = null;

export function showToast(message: string) {
  if (listener) listener(message);
}

const VISIBLE_MS = 2200;

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(12)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (m) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(m);
      opacity.setValue(0);
      lift.setValue(12);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(lift, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(({ finished }) => {
          if (finished) setMessage(null);
        });
      }, VISIBLE_MS);
    };
    return () => {
      listener = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [opacity, lift]);

  if (!message) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 92 }]}>
      <Animated.View
        style={[styles.bar, { opacity, transform: [{ translateY: lift }] }]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <View style={styles.tick}>
          <Icon name="check" size={14} color={colors.white} />
        </View>
        <Text style={styles.text}>{message}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing[4], right: spacing[4], alignItems: 'center', zIndex: 1100, elevation: 14 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: '#2B1206',
    borderRadius: radii.lg,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    maxWidth: 420,
    elevation: 14,
  },
  tick: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  text: { flexShrink: 1, fontFamily: 'Inter', fontSize: 14.5, fontWeight: '700', color: colors.white },
});
