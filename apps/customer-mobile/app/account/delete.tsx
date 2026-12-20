import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, KeyboardAvoidingView, Alert } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackArrow, Button, Icon } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { goBack } from '../../src/lib/nav';
import { useAuthStore } from '../../src/store/auth.store';

interface Check { bookings: number; orders: number; canDelete: boolean }

const GOES = ['Your name, number, email and photo', 'Your pets and their health records', 'Saved addresses', 'Messages, Dr. Woof chats and notifications', 'Reward points and offers'];

/** Deletes the customer's account for good. Refused while a visit or delivery is still under way. */
export default function DeleteAccountScreen() {
  const { clearTokens } = useAuthStore();
  const [check, setCheck] = useState<Check | null>(null);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setCheck(await wagApi.client.get<Check>('/users/me/deletion')); } catch { setError('Could not check your account. Check your connection and try again.'); }
  }, []);
  // Checked again on coming back, so cancelling the booking unlocks the button.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await wagApi.client.post('/users/me/deletion', { confirm: 'DELETE' });
      await clearTokens();
      router.replace('/(auth)/login');
      Alert.alert('Account deleted', 'Your account and personal details have been removed.');
    } catch (err: any) {
      setError(err?.message ?? 'Could not delete your account. Please try again.');
      setBusy(false);
    }
  };

  const ready = word.trim().toUpperCase() === 'DELETE';
  const blocked = check && !check.canDelete;

  return (
    <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack('/(tabs)/account')} accessibilityLabel="Go back"><BackArrow /></TouchableOpacity>
        <Text style={styles.title}>Delete my account</Text>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>Your account is removed straight away, in the app and on wagandtails.in. This cannot be undone.</Text>

        <View style={styles.card}>
          <Text style={styles.heading}>What is deleted</Text>
          {GOES.map((g) => (
            <View key={g} style={styles.row}><Icon name="close" size={13} color={colors.error} /><Text style={styles.item}>{g}</Text></View>
          ))}
          <Text style={[styles.heading, { marginTop: spacing[4] }]}>What we keep</Text>
          <Text style={styles.small}>Records of past bookings, orders and payments, because tax law asks us to. They are not used for anything else.</Text>
        </View>

        {blocked ? (
          <View style={[styles.card, styles.warn]}>
            <Text style={styles.heading}>Something is still in progress</Text>
            <Text style={styles.small}>Finish or cancel it first, then you can delete your account.</Text>
            {check.bookings > 0 && <Button variant="outline" fullWidth style={{ marginTop: spacing[3] }} onPress={() => router.push('/(tabs)/bookings' as any)}>{`See ${check.bookings} ${check.bookings === 1 ? 'booking' : 'bookings'}`}</Button>}
            {check.orders > 0 && <Button variant="outline" fullWidth style={{ marginTop: spacing[3] }} onPress={() => router.push('/store/orders' as any)}>{`See ${check.orders} store ${check.orders === 1 ? 'order' : 'orders'}`}</Button>}
          </View>
        ) : check ? (
          <>
            <Text style={styles.label}>Type DELETE to confirm</Text>
            <TextInput
              style={styles.input}
              value={word}
              onChangeText={setWord}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="DELETE"
              placeholderTextColor={colors.textDisabled}
              accessibilityLabel="Type DELETE to confirm"
            />
          </>
        ) : null}

        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {!check && error ? <Button variant="outline" fullWidth onPress={load}>Try again</Button> : null}

        {check?.canDelete ? (
          <TouchableOpacity style={[styles.delete, (!ready || busy) && styles.off]} disabled={!ready || busy} onPress={remove} accessibilityRole="button" accessibilityState={{ disabled: !ready || busy }}>
            <Text style={styles.deleteText}>{busy ? 'Deleting…' : 'Delete my account'}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.keep} onPress={() => goBack('/(tabs)/account')} disabled={busy} accessibilityRole="button"><Text style={styles.keepText}>Keep my account</Text></TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { padding: spacing[5], paddingBottom: spacing[12] },
  intro: { fontFamily: 'Inter', fontSize: 15, color: colors.textSecondary, lineHeight: 22, marginBottom: spacing[4] },
  card: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4], marginBottom: spacing[4] },
  warn: { borderColor: colors.marigold, backgroundColor: colors.marigoldBg },
  heading: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  item: { flex: 1, fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary },
  small: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textSecondary, lineHeight: 20 },
  label: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing[2] },
  input: { height: 52, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, paddingHorizontal: spacing[4], fontFamily: 'Inter', fontSize: 16, letterSpacing: 2, color: colors.textPrimary, marginBottom: spacing[4] },
  error: { fontFamily: 'Inter', fontSize: 13.5, color: colors.error, marginBottom: spacing[3], lineHeight: 19 },
  delete: { height: 52, borderRadius: radii.xl, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.4 },
  deleteText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.white },
  keep: { alignSelf: 'center', padding: spacing[4] },
  keepText: { fontFamily: 'Inter', fontSize: 14.5, fontWeight: '700', color: colors.brandBrown },
});
