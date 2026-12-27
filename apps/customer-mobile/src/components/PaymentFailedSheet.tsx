import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { format } from 'date-fns';
import { BottomSheet, Button, inr } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';

/**
 * Shown right after a payment fails or is closed. The booking is already saved and its time held, so "Pay now"
 * pays that same booking again instead of making a second one.
 */
export function PaymentFailedSheet({ visible, amount, title, when, until, paying, error, checking = false, onPay, onClose }: {
  visible: boolean;
  amount: number;
  /** For example "Full Grooming · CartPup". */
  title: string;
  /** When the service is booked for. */
  when: Date | null;
  /** When the held time runs out. */
  until: Date | null;
  paying: boolean;
  error?: string | null;
  /** They paid, but it is not confirmed yet: the button then only asks again. */
  checking?: boolean;
  onPay: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="auto">
      <View style={styles.body}>
        <Text style={styles.title}>{checking ? 'We are checking your payment' : "Payment didn't go through"}</Text>
        {checking ? (
          <Text style={styles.text}>Your booking is saved and your payment was made, but we could not confirm it yet. <Text style={styles.bold}>Please don't pay again.</Text> Check again in a moment, or contact us from Account, Help.</Text>
        ) : <Text style={styles.text}>
          Your booking is saved{until ? <> and the time is held for you until <Text style={styles.bold}>{format(until, 'h:mm a').toLowerCase()}</Text></> : ''}. Pay now to keep it. No money was taken.
        </Text>}
        <View style={styles.card}>
          <View style={styles.row}><Text style={styles.rowLabel} numberOfLines={1}>{title}</Text><Text style={styles.rowValue}>{inr(amount)}</Text></View>
          {!!when && <View style={[styles.row, styles.rowTop]}><Text style={styles.rowLabel}>{format(when, 'EEE, d MMM · h:mm a')}</Text><Text style={styles.rowValue}>Held 20 min</Text></View>}
        </View>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button onPress={onPay} loading={paying} fullWidth>{checking ? 'Check again' : `Pay ${inr(amount)} now`}</Button>
        <TouchableOpacity onPress={onClose} disabled={paying} style={styles.notNow} accessibilityRole="button">
          <Text style={styles.notNowText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing[5], paddingBottom: spacing[6] },
  title: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  text: { fontFamily: 'Inter', fontSize: 14, lineHeight: 21, color: colors.textSecondary, marginTop: spacing[2], marginBottom: spacing[4] },
  bold: { fontWeight: '800', color: colors.textPrimary },
  card: { backgroundColor: colors.biscuitLighter, borderRadius: radii.xl, paddingHorizontal: spacing[4], marginBottom: spacing[4] },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing[3], gap: spacing[3] },
  rowTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
  rowLabel: { flex: 1, fontFamily: 'Inter', fontSize: 13, color: colors.textSecondary },
  rowValue: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  error: { fontFamily: 'Inter', fontSize: 13, color: colors.error, marginBottom: spacing[3] },
  notNow: { alignItems: 'center', paddingVertical: spacing[4] },
  notNowText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.textMuted },
});
