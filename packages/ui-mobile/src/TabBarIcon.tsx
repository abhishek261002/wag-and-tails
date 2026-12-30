import React from 'react';
import { Animated, View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@wag/design-tokens';
import { Icon, type IconName } from './Icon';
import { useNudge } from './motion';

export interface TabBarIconProps {
  name: IconName;
  label: string;
  focused: boolean;
  /** Whether this tab is open now. The tab bar draws both looks at once and swaps them, so `focused` never changes. */
  open?: boolean;
}

// Mirrors the prototype's .tab / .tab__icon / .tab__pip / .tab__label rules:
// the active tab switches to the filled icon variant, turns brand brown,
// bolds its label and reveals a marigold pip above the glyph.
export function TabBarIcon({ name, label, focused, open }: TabBarIconProps) {
  const nudge = useNudge(focused && open, 0.78);
  const color = focused ? colors.brandBrown : colors.textDisabled;
  return (
    <View style={styles.tab}>
      <Animated.View style={[styles.iconBox, { transform: [{ scale: nudge }] }]}>
        {focused && <View style={styles.pip} />}
        <Icon name={name} size={22} color={color} variant={focused ? 'fill' : 'stroke'} />
      </Animated.View>
      <Text maxFontSizeMultiplier={1.15} style={[styles.label, { color }, focused && styles.labelActive]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Shared by both apps' Tabs screenOptions so the bar itself matches too.
// Use `useTabBarStyle()` in the layouts: on Android (edge-to-edge) the system navigation buttons or gesture bar sit
// at the bottom of the screen, and a fixed-height bar drawn there is overlapped by them. The hook adds the bottom
// inset to the bar's height and padding, so the icons always sit above the system bar.
const BAR_CONTENT_HEIGHT = 62; // room for the icon, its label and the pip, so nothing is cut off
export function useTabBarStyle() {
  const insets = useSafeAreaInsets();
  return {
    ...tabBarStyle,
    height: BAR_CONTENT_HEIGHT + insets.bottom,
    paddingBottom: Math.max(insets.bottom, 12),
  } as const;
}

export const tabBarStyle = {
  backgroundColor: 'rgba(255,255,255,0.94)',
  borderTopColor: colors.borderLight,
  borderTopWidth: 1,
  height: 66,
  paddingTop: 8,
  paddingBottom: 12,
} as const;

const styles = StyleSheet.create({
  tab: { alignItems: 'center', gap: 5, paddingVertical: 4, width: 64 },
  iconBox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  pip: {
    position: 'absolute',
    top: -7,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.marigold,
  },
  label: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '600', letterSpacing: 0.1 },
  labelActive: { fontWeight: '700' },
});
