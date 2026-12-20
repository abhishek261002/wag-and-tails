import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Input, Logo } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { cleanPhone } from '../../src/lib/phone';

export default function PartnerLoginScreen() {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  const next = () => {
    const result = cleanPhone(phone);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError('');
    router.push({ pathname: '/(auth)/otp', params: { phone: result.e164 } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          {/* Brand */}
          <View style={styles.brand}>
            <View style={styles.logoCircle}>
              <Logo size={44} ground={colors.marigold} />
            </View>
            <Text style={styles.brandName}>Wag & Tails</Text>
            <Text style={styles.brandSub}>Partner App</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>Sign in or sign up</Text>
            <Text style={styles.subtitle}>Enter your mobile number. We send a code to it on WhatsApp.</Text>

            <Input
              label="Mobile number"
              value={phone}
              onChangeText={(t) => { setPhone(t); setError(''); }}
              placeholder="10-digit mobile number"
              keyboardType="phone-pad"
              maxLength={13}
              error={error || undefined}
              returnKeyType="done"
              onSubmitEditing={next}
              accessibilityLabel="Mobile number"
            />

            <Button onPress={next} fullWidth style={{ marginTop: spacing[6] }}>Get code on WhatsApp</Button>
          </View>

          <Text style={styles.hint}>New here? The same code starts your partner application.</Text>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { paddingHorizontal: spacing[6], paddingTop: spacing[10], paddingBottom: spacing[10] },
  brand: { alignItems: 'center', marginBottom: spacing[10] },
  logoCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4] },
  brandName: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.brandBrown },
  brandSub: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: 2, letterSpacing: 1 },
  card: { backgroundColor: colors.white, borderRadius: radii['2xl'], padding: spacing[6], borderWidth: 1, borderColor: colors.borderLight },
  title: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[1] },
  subtitle: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginBottom: spacing[5] },
  hint: { textAlign: 'center', fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: spacing[5] },
  link: { color: colors.marigoldDark, fontWeight: '700' },
  devBox: { marginTop: spacing[6], backgroundColor: colors.infoLight, borderRadius: radii.lg, padding: spacing[4] },
  devTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.info, marginBottom: 6 },
  devText: { fontFamily: 'Inter', fontSize: 12, color: colors.info, marginBottom: 2 },
});
