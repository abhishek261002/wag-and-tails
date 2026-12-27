import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Linking, Alert, AppState, ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { Appear, Button, Icon, SUPPORT_CONTACT } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { useAuthStore } from '../../src/store/auth.store';
import { wagApi } from '../../src/lib/api';
import { askToDeleteAccount } from '../../src/lib/deleteAccount';
import { rememberApproval } from '../../src/lib/approval';

const SUPPORT_PHONE = SUPPORT_CONTACT.phoneUrl.replace('tel:', '');

export default function PendingApprovalScreen() {
  const { clearTokens, userId } = useAuthStore();
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState('');
  const entered = useRef(false);

  // Asks the server whether staff have approved the application, and goes straight in when they have.
  const check = useCallback(async (byHand = false) => {
    if (byHand) { setChecking(true); setCheckNote(''); }
    try {
      const profile: any = await wagApi.partner.getProfile();
      if (profile?.status === 'approved') {
        if (entered.current) return;
        entered.current = true;
        await rememberApproval(userId, true);
        router.replace('/(tabs)/jobs');
      } else if (byHand) {
        setCheckNote('Not approved yet. We check again each time you come back to this screen.');
      }
    } catch {
      if (byHand) setCheckNote('Could not check. Check your connection and try again.');
    } finally {
      if (byHand) setChecking(false);
    }
  }, [userId]);

  // Checked on arrival and whenever the app is brought back, so nobody has to restart it to get in.
  useFocusEffect(useCallback(() => {
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => sub.remove();
  }, [check]));
  const [missingPhotos, setMissingPhotos] = useState(0);
  const [aadhaarMissing, setAadhaarMissing] = useState(false);

  // A groomer who has not added enough tool photos cannot be approved: remind them here.
  useFocusEffect(useCallback(() => {
    wagApi.partner.tools()
      .then((t) => setMissingPhotos(t.required ? Math.max(0, t.rules.minPhotos - t.counts.photos) : 0))
      .catch(() => {});
    wagApi.partner.aadhaarStatus().then((a) => setAadhaarMissing(!a.done)).catch(() => {});
  }, []));

  const handleContactSupport = () => {
    Linking.openURL(SUPPORT_CONTACT.phoneUrl).catch(() => {
      Alert.alert('Contact support', `Call us at ${SUPPORT_PHONE}`);
    });
  };

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: async () => { await clearTokens(); router.replace('/(auth)/login'); } },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.iconCircle}>
          <Icon name="clock" size={44} color={colors.marigoldDark} />
        </View>
        <Text style={styles.title}>Application under review</Text>
        <Text style={styles.sub}>
          Thanks for signing up! Our team is reviewing your details. You'll be able to start
          taking jobs as soon as you're approved — this usually takes 1-2 business days.
        </Text>

        <Button onPress={() => check(true)} loading={checking} fullWidth>Check again</Button>
        <Text style={styles.checkNote} accessibilityLiveRegion="polite">{checkNote}</Text>

        {aadhaarMissing && (
          <Appear><View style={[styles.card, styles.warnCard]}>
            <Text style={styles.cardTitle}>One more step: your Aadhaar details</Text>
            <Text style={styles.cardText}>We cannot approve your application until you add your Aadhaar number and photos of the front and back of the card.</Text>
            <Button onPress={() => router.push('/account/aadhaar' as any)} fullWidth style={{ marginTop: spacing[3] }}>Add Aadhaar details</Button>
          </View></Appear>
        )}

        {missingPhotos > 0 && (
          <Appear><View style={[styles.card, styles.warnCard]}>
            <Text style={styles.cardTitle}>One more step: show us your tools</Text>
            <Text style={styles.cardText}>We cannot approve your application until you add {missingPhotos} more photo{missingPhotos === 1 ? '' : 's'} of the grooming tools you will use.</Text>
            <Button onPress={() => router.push('/account/tools?onboarding=1' as any)} fullWidth style={{ marginTop: spacing[3] }}>Add tool photos</Button>
          </View></Appear>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Need this sped up?</Text>
          <Text style={styles.cardText}>Contact our support team and we'll help you out.</Text>
          <Button
            variant="outline"
            onPress={handleContactSupport}
            fullWidth
            leftIcon={<Icon name="phone" size={16} color={colors.brandBrown} />}
            style={{ marginTop: spacing[3] }}
          >
            Contact staff
          </Button>
        </View>

        <Text style={styles.logout} onPress={handleLogout}>Log out</Text>
        <Text style={styles.logout} onPress={askToDeleteAccount}>Delete my account</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { flexGrow: 1, paddingHorizontal: spacing[6], paddingTop: spacing[10], paddingBottom: spacing[10], alignItems: 'center' },
  checkNote: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', minHeight: 18, marginTop: spacing[2], marginBottom: spacing[3] },
  iconCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.marigoldBg, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[6] },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize['2xl'], fontWeight: '800', color: colors.textPrimary, textAlign: 'center', marginBottom: spacing[3] },
  sub: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginBottom: spacing[5] },
  card: { width: '100%', backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[5], borderWidth: 1, borderColor: colors.borderLight, marginBottom: spacing[4] },
  cardTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing[1] },
  cardText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted },
  warnCard: { borderColor: colors.marigold, backgroundColor: colors.marigoldBg },
  logout: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, fontWeight: '600', textDecorationLine: 'underline' },
});
