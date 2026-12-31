import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, KeyboardAvoidingView, type TextInputProps } from 'react-native';
import { SafeAreaView, Skeleton, Button, showToast, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { goBack } from '../../src/lib/nav';
import { payToText } from '../../src/lib/payTo';

/** Where the team sends this partner's earnings: a UPI ID or a bank account. Only one is kept at a time. */
export default function PayToScreen() {
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [type, setType] = useState<'upi' | 'bank'>('upi');
  const [upiId, setUpiId] = useState('');
  const [name, setName] = useState('');
  const [account, setAccount] = useState('');
  const [again, setAgain] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    wagApi.partner.getProfile().then((p: any) => {
      if (p?.bankAccountNumber) setType('bank');
      setSaved(payToText(p));
    }).catch(() => setError('Could not load. Check your connection and try again.'));
  };
  useEffect(load, []);

  const save = async () => {
    setError('');
    if (type === 'upi' && !/^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$/.test(upiId.trim())) { setError('Enter a valid UPI ID, like name@bank.'); return; }
    if (type === 'bank') {
      if (name.trim().length < 2) { setError('Enter the name on the bank account.'); return; }
      if (!/^\d{6,20}$/.test(account)) { setError('Enter a valid account number.'); return; }
      if (account !== again) { setError('The two account numbers do not match.'); return; }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) { setError('Enter a valid IFSC code, like HDFC0001234.'); return; }
    }
    setBusy(true);
    try {
      await wagApi.partner.updateProfile({ payTo: type === 'upi' ? { type, upiId: upiId.trim() } : { type, name: name.trim(), account, ifsc } });
      showToast('Details saved');
      goBack();
    } catch (err: any) {
      setError(err?.message ?? 'Could not save. Please try again.');
    } finally { setBusy(false); }
  };

  const field = (label: string, value: string, onChangeText: (v: string) => void, more: TextInputProps) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChangeText} accessibilityLabel={label} placeholderTextColor={colors.textMuted} autoCorrect={false} autoComplete="off" {...more} />
    </View>
  );
  const digits = (set: (v: string) => void) => (v: string) => set(v.replace(/\D/g, ''));

  return (
    <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back"><BackArrow /></TouchableOpacity>
        <Text style={styles.title}>Bank or UPI details</Text>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {saved === undefined && !error ? <Skeleton kind="rows" what="your details" /> : saved === undefined ? <Button onPress={load} fullWidth>Try again</Button> : (
          <>
            <Text style={styles.intro}>We send your earnings from online-paid jobs here.</Text>
            {saved ? <View style={styles.card}><Text style={styles.cardTitle}>Saved</Text><Text style={styles.cardText}>We pay {saved}. To change it, fill in the new details below.</Text></View> : null}
            <View style={styles.tabs}>
              {([['upi', 'UPI ID'], ['bank', 'Bank account']] as const).map(([k, l]) => (
                <TouchableOpacity key={k} style={[styles.tab, type === k && styles.tabOn]} onPress={() => { setType(k); setError(''); }} accessibilityRole="tab" accessibilityState={{ selected: type === k }}>
                  <Text style={[styles.tabText, type === k && styles.tabTextOn]}>{l}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {type === 'upi' ? field('UPI ID', upiId, setUpiId, { placeholder: 'name@bank', autoCapitalize: 'none', keyboardType: 'email-address', maxLength: 100 }) : (
              <>
                {field('Name on the account', name, setName, { autoCapitalize: 'words', maxLength: 100 })}
                {field('Account number', account, digits(setAccount), { keyboardType: 'number-pad', maxLength: 20 })}
                {field('Account number again', again, digits(setAgain), { keyboardType: 'number-pad', maxLength: 20 })}
                {field('IFSC code', ifsc, (v) => setIfsc(v.toUpperCase().replace(/[^A-Z0-9]/g, '')), { placeholder: 'HDFC0001234', autoCapitalize: 'characters', maxLength: 11 })}
              </>
            )}
            <Button onPress={save} fullWidth loading={busy} style={{ marginTop: spacing[3] }}>Save details</Button>
          </>
        )}
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingVertical: spacing[3] },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  content: { padding: spacing[5], gap: spacing[3] },
  intro: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  card: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.success, padding: spacing[4], gap: spacing[1] },
  cardTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  cardText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  tabs: { flexDirection: 'row', gap: spacing[3] },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing[3], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  tabOn: { borderColor: colors.brandBrown, backgroundColor: colors.brandBrown },
  tabText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  tabTextOn: { color: colors.white },
  label: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing[2] },
  input: { backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, paddingHorizontal: spacing[4], paddingVertical: spacing[3], fontFamily: 'Inter', fontSize: 16, color: colors.textPrimary },
  error: { fontFamily: 'Inter', fontSize: 13, color: '#B42318' },
});
