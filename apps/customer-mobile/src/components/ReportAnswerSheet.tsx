import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { BottomSheet, Button, Chosen, showToast } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';

/** The server accepts only these (DR_WOOF_REPORT_REASONS in ai-pet-chat.service.ts). */
const REASONS = ['Wrong or misleading', 'Could harm my pet', 'Rude or inappropriate', 'Something else'];

/** "Report this answer" for Dr. Woof. Google Play asks for this in every app with an AI chat. */
export function ReportAnswerSheet({ messageId, onClose, onReported }: { messageId: string | null; onClose: () => void; onReported: (id: string) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (messageId) { setReason(null); setBusy(false); } }, [messageId]);

  const send = async () => {
    if (!messageId || !reason || busy) return;
    setBusy(true);
    try {
      await wagApi.ai.reportDrWoofAnswer(messageId, reason);
      onReported(messageId);
      onClose();
      showToast('Thank you. Our team will look at this answer.');
    } catch {
      Alert.alert('Could not send your report', 'Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={!!messageId} onDismiss={onClose} snapPoints="70%">
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>Report this answer</Text>
          <Text style={styles.sub}>What is wrong with it? We will send your question and this answer to our team.</Text>
          <View style={{ gap: spacing[2] }}>
            {REASONS.map((r) => {
              const on = r === reason;
              return (
                <TouchableOpacity key={r} onPress={() => setReason(r)} style={[styles.reason, on && styles.reasonOn]} accessibilityRole="radio" accessibilityLabel={r} accessibilityState={{ selected: on }}>
                  <View style={[styles.radio, on && styles.radioOn]}><Chosen on={on} style={styles.radioDot} /></View>
                  <Text style={[styles.reasonText, on && { fontWeight: '800' }]}>{r}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <Button fullWidth onPress={send} loading={busy} disabled={!reason}>Send report</Button>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing[5], paddingBottom: spacing[4] },
  title: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: spacing[1], marginBottom: spacing[4] },
  reason: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  reasonOn: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  reasonText: { fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, flex: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  footer: { flexDirection: 'row', gap: spacing[3], paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[6], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white },
});
