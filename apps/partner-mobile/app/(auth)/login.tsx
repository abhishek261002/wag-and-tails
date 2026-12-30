import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  KeyboardAvoidingView,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { Button, Input, Logo } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { cleanPhone } from '../../src/lib/phone';

type Mode = 'signup' | 'login';

export default function PartnerLoginScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  const next = () => {
    const result = cleanPhone(phone);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError('');
    router.push({ pathname: '/(auth)/otp', params: { phone: result.e164, mode } });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          {/* Brand */}
          <View style={styles.brand}>
            <View style={styles.logoCircle}>
              <Logo size={58} />
            </View>
            <Text style={styles.brandName}>Wag & Tails</Text>
            <Text style={styles.brandSub}>Partner App</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.modeRow} accessibilityRole="tablist">
              {([['signup', 'Sign up'], ['login', 'Log in']] as [Mode, string][]).map(([m, label]) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.modeBtn, mode === m && styles.modeBtnOn]}
                  onPress={() => { setMode(m); setError(''); }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === m }}
                >
                  <Text style={[styles.modeText, mode === m && styles.modeTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.title}>{mode === 'signup' ? 'Become a partner' : 'Welcome back'}</Text>
            <Text style={styles.subtitle}>
              {mode === 'signup' ? 'New here? Enter your number and we send a code on WhatsApp to start your application.' : 'Enter your number and we send a code on WhatsApp.'}
            </Text>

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

            <Button onPress={next} fullWidth style={{ marginTop: spacing[6] }}>{mode === 'signup' ? 'Sign up with phone number' : 'Log in with phone number'}</Button>
          </View>

          <Text style={styles.hint}>Already a Wag & Tails customer? You can use the same number here.</Text>
          <Text style={styles.hint}>
            By continuing, you agree to our{' '}
            <Text style={styles.link} onPress={() => router.push('/account/terms' as any)}>Partner Terms</Text>
            {' '}and{' '}
            <Text style={styles.link} onPress={() => router.push('/legal/privacy' as any)}>Privacy Policy</Text>
          </Text>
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
  modeRow: { flexDirection: 'row', backgroundColor: colors.biscuitLight, borderRadius: radii.lg, padding: 4, marginBottom: spacing[5] },
  modeBtn: { flex: 1, height: 42, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  modeBtnOn: { backgroundColor: colors.white },
  modeText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '600', color: colors.textMuted },
  modeTextOn: { color: colors.brandBrown, fontWeight: '800' },
  title: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[1] },
  subtitle: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20, minHeight: 40, color: colors.textMuted, marginBottom: spacing[5] }, // two lines kept for both tabs
  hint: { textAlign: 'center', fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: spacing[5] },
  link: { color: colors.marigoldDark, fontWeight: '700' },
  devBox: { marginTop: spacing[6], backgroundColor: colors.infoLight, borderRadius: radii.lg, padding: spacing[4] },
  devTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.info, marginBottom: 6 },
  devText: { fontFamily: 'Inter', fontSize: 12, color: colors.info, marginBottom: 2 },
});
