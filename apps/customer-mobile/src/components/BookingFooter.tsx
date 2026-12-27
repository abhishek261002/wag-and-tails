import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';

interface Props {
  /** Usually the amount so far. */
  main: string;
  sub: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
}

/**
 * The bar under a booking screen: amount on the left, the next action on the right. The screen leaves out its bottom
 * safe area, so the bar's white reaches the screen's edge.
 */
export function BookingFooter({ main, sub, label, onPress, disabled, loading, error }: Props) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: spacing[3] + bottom }]}>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.row}>
        <View style={styles.left}>
          <Text style={styles.main} numberOfLines={1}>{main}</Text>
          <Text style={styles.sub} numberOfLines={2}>{sub}</Text>
        </View>
        <Button onPress={onPress} disabled={disabled} loading={loading} style={styles.button}>{label}</Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: spacing[5], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white },
  error: { fontFamily: 'Inter', fontSize: 13, color: colors.error, textAlign: 'center', marginBottom: spacing[2] },
  // Room for two lines on the left and a fixed split, so neither the bar nor the button changes size as the words do.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 56 },
  left: { width: 136 },
  main: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 1 },
  button: { flex: 1 },
});
