import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from '@wag/design-tokens';
import { Icon } from './Icon';

/**
 * The round back button face: a soft circle with a left chevron, as on the Earnings screens. Put it inside the
 * touchable that goes back (it draws no touch handling itself), so every screen's back button looks the same.
 */
export function BackArrow({ size = 40 }: { size?: number }) {
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={styles.flip}><Icon name="chev" size={Math.round(size * 0.45)} color={colors.textPrimary} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ scaleX: -1 }] },
});
