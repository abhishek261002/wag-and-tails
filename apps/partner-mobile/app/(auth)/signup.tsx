import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Alert,
  KeyboardAvoidingView, Platform, TouchableOpacity, Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { Button, Input, Icon, ListState, OptionPicker, useFormBack } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/auth.store';
import { goBack as safeBack } from '../../src/lib/nav';
import { useServiceCities } from '../../src/lib/cities';

type Role = 'groomer' | 'walker' | 'both';
const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: 'groomer', label: 'Groomer', hint: 'Bath, haircut and care at the customer\'s home' },
  { value: 'walker', label: 'Walker', hint: 'Dog walks near the customer' },
  { value: 'both', label: 'Both', hint: 'Take grooming and walking jobs' },
];
const rolesToModes = (r: Role): ('grooming' | 'walking')[] =>
  r === 'both' ? ['grooming', 'walking'] : r === 'groomer' ? ['grooming'] : ['walking'];

export default function PartnerSignupScreen() {
  const { setTokens } = useAuthStore();
  // The number was proven with a WhatsApp code on the screen before.
  const { phone, token, fromLogin } = useLocalSearchParams<{ phone?: string; token?: string; fromLogin?: string }>();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [cityOpen, setCityOpen] = useState(false);
  const { cities, failed: citiesFailed, reload: reloadCities } = useServiceCities();
  const [role, setRole] = useState<Role | null>(null);
  const [groomsCats, setGroomsCats] = useState(true);
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const includesGrooming = role === 'groomer' || role === 'both';

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to add your picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) setPhoto(result.assets[0]);
  };

  const errMsg = (err: any, fallback: string) =>
    err?.response?.data?.message ?? err?.message ?? fallback;

  const validateDetails = (): string | null => {
    const ageNum = parseInt(age, 10);
    if (!firstName.trim() || !lastName.trim()) return 'Please fill in your name.';
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return 'Enter a valid email address, or leave it empty.';
    if (!age.trim() || Number.isNaN(ageNum) || ageNum < 18) return 'You must be at least 18 years old to sign up as a partner.';
    if (!address.trim()) return 'Please enter your address.';
    if (!city) return 'Please choose the city you want to operate in.';
    if (!role) return 'Choose what you want to do: groomer, walker or both.';
    return null;
  };

  // Creates the account, then goes to the Aadhaar page: the number and card photos are saved to that account.
  const submitApplication = async () => {
    const problem = validateDetails();
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await wagApi.auth.registerPartner({
        signupToken: token!,
        email: email.trim().toLowerCase() || undefined,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: parseInt(age, 10),
        address: address.trim(),
        city: city!,
        modes: rolesToModes(role!),
        groomsCats: includesGrooming ? groomsCats : undefined,
      });
      await setTokens(res.tokens.accessToken, res.tokens.refreshToken, res.user.id);

      if (photo) {
        try {
          await wagApi.partner.uploadProfilePhoto(res.user.id, {
            uri: photo.uri,
            name: photo.fileName ?? 'photo.jpg',
            type: photo.mimeType ?? 'image/jpeg',
          });
        } catch {
          // Photo upload failing shouldn't block the application from going through.
        }
      }

      // Next the Aadhaar page. After it groomers show their tools; walkers go straight to review.
      router.replace(`/account/aadhaar?next=${includesGrooming ? 'tools' : 'review'}` as any);
    } catch (err: any) {
      const tooMany = (err?.response?.status ?? err?.status) === 429;
      setError(tooMany ? 'Too many sign-up attempts from this connection. Please try again in an hour.' : errMsg(err, 'Could not submit your application. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const goBack = useFormBack({
    step: 0,
    goStep: () => {},
    dirty: !!(firstName.trim() || lastName.trim() || email.trim() || address.trim() || photo),
    leave: () => { setError(''); safeBack('/(auth)/login'); },
  });

  // Opened without a verified number (reload or an old link): start from the login screen.
  if (!token) return <Redirect href="/(auth)/login" />;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <TouchableOpacity onPress={goBack} accessibilityLabel="Go back" style={styles.backRow}>
              <Icon name="back" size={18} color={colors.brandBrown} />
              <Text style={styles.back}>Back</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Become a partner</Text>
          <Text style={styles.subtitle}>
            {fromLogin ? 'There is no partner account for this number yet, so let’s create one.\n' : ''}Step 1 of 2 · Your details
          </Text>
          <View style={styles.progressRow}>
            <View style={[styles.progressSeg, styles.progressSegActive]} />
            <View style={styles.progressSeg} />
          </View>

          <TouchableOpacity style={styles.photoPicker} onPress={pickPhoto} accessibilityLabel="Add your photo">
            {photo ? (
              <Image source={{ uri: photo.uri }} style={styles.photoPreview} />
            ) : (
              <>
                <Icon name="cam" size={32} color={colors.textMuted} />
                <Text style={styles.photoLabel}>Add photo</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Input label="First name" value={firstName} onChangeText={setFirstName} placeholder="Ritika" accessibilityLabel="First name" />
            </View>
            <View style={{ width: spacing[3] }} />
            <View style={{ flex: 1 }}>
              <Input label="Last name" value={lastName} onChangeText={setLastName} placeholder="Sharma" accessibilityLabel="Last name" />
            </View>
          </View>
          <Text style={styles.hint}>Use your name exactly as it appears on your Aadhaar.</Text>
          <View style={{ height: spacing[4] }} />

          <View style={styles.verified}>
            <Icon name="check" size={16} color={colors.success} />
            <Text style={styles.verifiedText}>{phone} verified on WhatsApp</Text>
          </View>
          <View style={{ height: spacing[4] }} />
          <Input label="Email (optional)" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" accessibilityLabel="Email address" />
          <View style={{ height: spacing[4] }} />
          <Input label="Age" value={age} onChangeText={setAge} placeholder="28" keyboardType="number-pad" maxLength={2} accessibilityLabel="Age" />
          <View style={{ height: spacing[4] }} />
          <Input label="Address" value={address} onChangeText={setAddress} placeholder="Your home address" multiline accessibilityLabel="Address" />
          <View style={{ height: spacing[5] }} />

          <Text style={styles.fieldLabel}>City you want to operate in</Text>
          {cities ? (
            <TouchableOpacity style={styles.citySelect} onPress={() => setCityOpen(true)} accessibilityRole="button" accessibilityLabel="Choose your city">
              <Text style={city ? styles.cityValue : styles.cityPlaceholder}>{city ?? 'Choose your city'}</Text>
              <Icon name="chevD" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : (
            <ListState loading failed={citiesFailed} onRetry={reloadCities} what="the city list" />
          )}

          <Text style={[styles.fieldLabel, { marginTop: spacing[2] }]}>What would you like to do?</Text>
          {ROLE_OPTIONS.map((r) => {
            const active = role === r.value;
            return (
              <TouchableOpacity
                key={r.value}
                style={[styles.roleRow, active && styles.roleRowActive]}
                onPress={() => setRole(r.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <View style={[styles.radio, active && styles.radioActive]}>
                  {active && <View style={styles.radioDot} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleLabel}>{r.label}</Text>
                  <Text style={styles.roleHint}>{r.hint}</Text>
                </View>
              </TouchableOpacity>
            );
          })}

          {includesGrooming && (
            <TouchableOpacity style={styles.checkRow} onPress={() => setGroomsCats(!groomsCats)} accessibilityRole="checkbox" accessibilityState={{ checked: groomsCats }}>
              <View style={[styles.checkBox, groomsCats && styles.checkBoxActive]}>
                {groomsCats && <Icon name="check" size={14} color={colors.white} />}
              </View>
              <Text style={styles.checkLabel}>I also groom cats</Text>
            </TouchableOpacity>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={[styles.hint, { marginTop: spacing[5] }]}>Next: your Aadhaar number and photos of the card, so our team can verify you.</Text>
          <Button onPress={submitApplication} fullWidth loading={loading} style={{ marginTop: spacing[3] }}>Continue</Button>

          <Text style={styles.footerHint}>
            Already have an account?{' '}
            <Text style={styles.link} onPress={() => router.replace('/(auth)/login')}>Log in</Text>
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
      <OptionPicker visible={cityOpen} title="Choose your city" options={cities ?? []} value={city} onSelect={setCity} onDismiss={() => setCityOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { paddingHorizontal: spacing[6], paddingBottom: spacing[10] },
  topBar: { paddingTop: spacing[4], paddingBottom: spacing[2] },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 24, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[1] },
  subtitle: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginBottom: spacing[3], lineHeight: 20 },
  progressRow: { flexDirection: 'row', gap: 4, marginBottom: spacing[6] },
  progressSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.borderLight },
  progressSegActive: { backgroundColor: colors.brandBrown },
  photoPicker: { alignSelf: 'center', width: 96, height: 96, borderRadius: 48, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.borderLight, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', marginBottom: spacing[6], overflow: 'hidden' },
  photoPreview: { width: 96, height: 96, borderRadius: 48 },
  photoLabel: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, marginTop: 4 },
  row: { flexDirection: 'row' },
  fieldLabel: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing[3] },
  citySelect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[4], paddingVertical: spacing[4], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, marginBottom: spacing[4] },
  cityValue: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  cityPlaceholder: { fontFamily: 'Inter', fontSize: 15, color: colors.textMuted },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[4], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white, marginBottom: spacing[2] },
  roleRowActive: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderLight, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  roleLabel: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  roleHint: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3], marginTop: spacing[4] },
  checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.borderLight, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkBoxActive: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  checkLabel: { fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, lineHeight: 20 },
  verified: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], padding: spacing[4], borderRadius: radii.lg, backgroundColor: colors.successLight },
  verifiedText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.success },
  hint: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[2] },
  error: { fontFamily: 'Inter', fontSize: 13, color: colors.error, marginTop: spacing[4], lineHeight: 18 },
  footerHint: { textAlign: 'center', fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: spacing[5] },
  link: { color: colors.marigoldDark, fontWeight: '700', fontFamily: 'Inter', fontSize: 14 },
});
