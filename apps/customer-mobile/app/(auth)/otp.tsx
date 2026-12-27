import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  Alert, Keyboard, KeyboardAvoidingView,
} from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { Button, BackArrow, Icon, showToast } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/auth.store';
import { goBack } from '../../src/lib/nav';
import { warmHome } from '../../src/lib/startup';
import { useAfterSlide } from '../../src/lib/afterSlide';

const OTP_LENGTH = 6;

export default function OtpScreen() {
  const { phone, mode } = useLocalSearchParams<{ phone: string; mode?: string }>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<'sending' | 'sent' | 'failed'>('sending');
  const [resendAt, setResendAt] = useState(0);
  const [left, setLeft] = useState(0);
  const [mockOtp, setMockOtp] = useState<string | null>(null);
  const [error, setError] = useState('');
  const box = useRef<TextInput>(null);
  /** The code last sent for checking by itself: each one is tried once, then it is the customer's button. */
  const tried = useRef('');
  const busy = useRef(false);
  const slid = useAfterSlide();
  const { setTokens } = useAuthStore();

  useEffect(() => { if (phone) sendOtp(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The keyboard waits for the page to finish sliding in.
  useEffect(() => { if (slid) box.current?.focus(); }, [slid]);

  // Counted against the clock, so it is still right after a visit to WhatsApp.
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    tick();
    if (!resendAt) return;
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [resendAt]);

  const sendOtp = async () => {
    setSending('sending');
    setError('');
    try {
      const res = await wagApi.auth.requestOtp({ phone: phone! });
      // In mock mode the backend returns the OTP for testing
      if ((res as any).otp) setMockOtp((res as any).otp);
      setSending('sent');
      setResendAt(Date.now() + 30_000);
    } catch (err: any) {
      setSending('failed');
      setResendAt(0);
      setError(err?.statusCode === 429 ? err.message : 'We could not send the code. Please try again.');
    }
  };

  const change = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setCode(digits);
    setError('');
    if (digits.length === OTP_LENGTH && tried.current !== digits) verify(digits);
  };

  const verify = async (digits: string) => {
    if (digits.length < OTP_LENGTH || busy.current) return;
    busy.current = true;
    tried.current = digits;
    setLoading(true);
    try {
      const res: any = await wagApi.auth.verifyOtp({ phone: phone!, otp: digits });
      if (res.isNewUser) {
        // No account for this number yet: collect name, city and pets. register() re-verifies (and consumes) this
        // same code. Someone who chose "Log in" with a new number is told, and carries on creating an account.
        router.push({ pathname: '/(auth)/register', params: { phone: phone!, otp: digits, fromLogin: mode === 'login' ? '1' : '' } });
      } else {
        // Returning customer: the OTP check already logged them in. Someone who chose "Sign up" is told so.
        if (res.user.role !== 'customer') {
          Alert.alert('Wrong app', 'This number belongs to a service partner account. Please use the Wag & Tails Partner app.');
          return;
        }
        Keyboard.dismiss();
        await setTokens(res.tokens.accessToken, res.tokens.refreshToken, res.user.id, res.user.role);
        // Home is fetched while the button still turns, so it opens complete.
        await warmHome(1500);
        router.replace('/(tabs)/home');
        if (mode === 'signup') showToast('Welcome back! You already have an account, so we logged you in.');
      }
    } catch (err: any) {
      setError(err?.message ?? 'Please check the code and try again.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  // Opened without a number (reload or stale deep link): start from the login screen.
  if (!phone) return <Redirect href="/(auth)/login" />;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={styles.container}>
          <TouchableOpacity onPress={() => goBack('/(auth)/login')} style={styles.backBtn}>
            <BackArrow />
          </TouchableOpacity>

          <Text style={styles.title}>Verify your number</Text>
          <Text style={styles.subtitle}>
            {sending === 'sent' ? 'We sent a 6-digit code on WhatsApp to' : sending === 'sending' ? 'Sending a 6-digit code on WhatsApp to' : 'We could not send a code on WhatsApp to'}{'\n'}
            <Text style={styles.phone}>{phone}</Text>
          </Text>

          {mockOtp && (
            <View style={styles.devBanner}>
              <Text style={styles.devText}>Dev OTP: {mockOtp}</Text>
            </View>
          )}

          {/* One field under six boxes: typing, pasting and filling in from the keyboard all land in the same place. */}
          <View style={styles.otpRow}>
            {Array.from({ length: OTP_LENGTH }, (_, i) => (
              <View key={i} style={[styles.otpBox, (code[i] || i === code.length) && styles.otpBoxFilled, !code[i] && { backgroundColor: colors.white }]} importantForAccessibility="no-hide-descendants">
                <Text style={styles.otpDigit}>{code[i] ?? ''}</Text>
              </View>
            ))}
            <TextInput
              ref={box}
              style={styles.otpField}
              value={code}
              onChangeText={change}
              maxLength={OTP_LENGTH}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              caretHidden
              accessibilityLabel="6-digit code"
            />
          </View>
          {/* Always takes its line, so a message moves nothing. */}
          <Text style={styles.otpError} accessibilityLiveRegion="polite">{error || ' '}</Text>

          <Button
            onPress={() => verify(code)}
            fullWidth
            loading={loading}
            disabled={code.length < OTP_LENGTH}
            style={styles.verifyBtn}
          >
            Verify & Continue
          </Button>

          <View style={styles.resendRow}>
            <Text style={styles.resendLabel}>Didn't receive the code? </Text>
            {sending === 'sending' ? (
              <Text style={styles.timerText}>Sending…</Text>
            ) : left > 0 ? (
              <Text style={styles.timerText}>Resend in {left}s</Text>
            ) : (
              <TouchableOpacity onPress={sendOtp} hitSlop={10}>
                <Text style={styles.resendLink}>Resend OTP</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.waNote}>
            <Icon name="chat" size={15} color={colors.success} />
            <Text style={styles.waNoteText}>Your OTP comes on WhatsApp, not by SMS. Check your WhatsApp chats.</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { flex: 1, paddingHorizontal: spacing[6], paddingTop: spacing[6] },
  backBtn: { marginBottom: spacing[8] },
  backText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize['3xl'], fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  subtitle: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, marginBottom: spacing[8], lineHeight: 24 },
  phone: { fontWeight: '700', color: colors.textPrimary },
  devBanner: { backgroundColor: colors.infoLight, borderRadius: radii.md, padding: spacing[3], marginBottom: spacing[5] },
  devText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.info, fontWeight: '600' },
  otpRow: { flexDirection: 'row', gap: spacing[2], justifyContent: 'center', marginBottom: spacing[2] },
  otpField: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent' },
  otpError: { fontFamily: 'Inter', fontSize: 13, lineHeight: 18, color: colors.error, textAlign: 'center', marginBottom: spacing[4] },
  otpDigit: { fontFamily: 'Inter', fontSize: typography.fontSize.xl, fontWeight: '700', color: colors.textPrimary },
  otpBox: {
    width: 48, height: 56, borderRadius: radii.md, borderWidth: 2,
    borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white,
  },
  otpBoxFilled: { borderColor: colors.marigold, backgroundColor: colors.marigoldBg },
  verifyBtn: { marginBottom: spacing[5] },
  waNote: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 7, marginTop: spacing[5] },
  waNoteText: { flexShrink: 1, fontFamily: 'Inter', fontSize: 12.5, lineHeight: 18, color: colors.textSecondary },
  resendRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  resendLabel: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted },
  timerText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted, fontWeight: '600' },
  resendLink: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.marigoldDark, fontWeight: '700' },
});
