import React, { useEffect, useRef, useState } from 'react';
import { Animated, View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radii } from '@wag/design-tokens';

export interface OfflineNoticeProps {
  visible: boolean;
  /** Something else already floats above the tab bar: sit above that. */
  raised?: boolean;
}

// Floats above the tab bar and lets touches through, so it never blocks a button.
export function OfflineNotice({ visible, raised = false }: OfflineNoticeProps) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(fade, { toValue: visible ? 1 : 0, duration: 200, useNativeDriver: true })
      .start(({ finished }) => { if (finished && !visible) setMounted(false); });
  }, [visible, fade]);
  if (!mounted && !visible) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + (raised ? 168 : 84), opacity: fade }]}>
      <View style={styles.pill} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Text style={styles.text}>No internet connection. Some details may be missing.</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing[4], right: spacing[4], alignItems: 'center', zIndex: 1000, elevation: 12 },
  pill: { backgroundColor: colors.textPrimary, borderRadius: radii.full, paddingHorizontal: spacing[4], paddingVertical: spacing[2], elevation: 12 },
  text: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.white, textAlign: 'center' },
});
