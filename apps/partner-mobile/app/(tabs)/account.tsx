import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { format } from 'date-fns';
import { SafeAreaView } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon, RowItem, TextBone } from '@wag/ui-mobile';
import { askToDeleteAccount } from '../../src/lib/deleteAccount';
import { useProfile } from '../../src/lib/profile';
import { useAuthStore } from '../../src/store/auth.store';

export default function PartnerAccountScreen() {
  const { data: profile } = useProfile();
  const clearTokens = useAuthStore((s) => s.clearTokens);

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: async () => { await clearTokens(); router.replace('/(auth)/login'); } },
    ]);
  };

  const name = profile?.name ?? '';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w: string) => w.charAt(0).toUpperCase()).join('');
  const reviewCount: number = profile?.reviewCount ?? 0;
  const modes: string[] = profile?.modes ?? [];
  const roles = [modes.includes('grooming') && 'Groomer', modes.includes('walking') && 'Walker'].filter(Boolean) as string[];
  const since = profile?.since ? format(new Date(profile.since), 'MMM yyyy') : '–';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>My Account</Text>

        <View style={styles.hero}>
          <View style={styles.brandCard}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
            <View style={{ flex: 1 }}>
              {profile ? <Text style={styles.name} numberOfLines={1}>{name}</Text> : <TextBone style={styles.name} w={140} color="rgba(255,255,255,0.18)" />}
              <View style={styles.heroStatRow}>
                <Icon name="star" size={14} color={colors.marigold} variant="fill" />
                {!profile ? <Text style={styles.ratingSub}> </Text> : reviewCount > 0 ? (
                  <>
                    <Text style={styles.ratingNum}>{profile.rating.toFixed(1)}</Text>
                    <Text style={styles.ratingSub}>· {reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</Text>
                  </>
                ) : (
                  <Text style={styles.ratingSub}>New · no reviews yet</Text>
                )}
              </View>
              {!!profile?.city && (
                <View style={styles.heroStatRow}>
                  <Icon name="pin" size={13} color="rgba(255,255,255,0.65)" />
                  <Text style={styles.ratingSub} numberOfLines={1}>{profile.city}</Text>
                </View>
              )}
            </View>
            <View style={styles.roles}>
              {roles.map((r) => <View key={r} style={styles.rolePill}><Text style={styles.rolePillText}>{r}</Text></View>)}
            </View>
          </View>
          <View style={styles.tiles}>
            <Tile value={profile ? String(profile.completedJobs) : '–'} label="Jobs done" />
            <Tile value={profile ? String(reviewCount) : '–'} label="Reviews" />
            <Tile value={since} label="Partner since" />
          </View>
        </View>

        <MenuSection title="Store">
          <RowItem icon="bag" title="My orders" sub="Store orders and where they are" onPress={() => router.push('/store/orders' as any)} />
        </MenuSection>

        <MenuSection title="Service Settings">
          <RowItem icon="pin" title="Service City" onPress={() => router.push('/account/service-city' as any)} />
          <RowItem icon="cal" title="Working Hours" onPress={() => router.push('/account/working-hours' as any)} />
        </MenuSection>

        <MenuSection title="Account">
          {/* "Documents & Verification" is hidden: nobody can see those uploads (the website plugin, the only panel, has no
              page for them), so it promised a review that could not happen. Aadhaar and tools below are what is checked. */}
          <RowItem icon="shield" title="Aadhaar details" sub="Your Aadhaar number and card photos" onPress={() => router.push('/account/aadhaar' as any)} />
          <RowItem icon="wallet" title="Bank or UPI details" sub="Where we send your earnings" onPress={() => router.push('/account/pay-to' as any)} />
          <RowItem icon="scissors" title="Your tools" sub="Photos and videos of your grooming tools" onPress={() => router.push('/account/tools' as any)} />
          <RowItem icon="star" title="Reviews" onPress={() => router.push('/account/reviews' as any)} />
        </MenuSection>

        <MenuSection title="Support">
          <RowItem icon="help" title="Help & Support" onPress={() => router.push('/account/support' as any)} />
          <RowItem icon="doc" title="Terms of Service" onPress={() => router.push('/account/terms' as any)} />
          <RowItem icon="shield" title="Privacy policy" onPress={() => router.push('/legal/privacy' as any)} />
          <RowItem icon="close" title="Delete my account" onPress={askToDeleteAccount} />
        </MenuSection>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Icon name="logout" size={16} color={colors.error} />
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>
        <Text style={styles.version}>Wag & Tails Partner v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingBottom: spacing[12] },
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary, paddingHorizontal: spacing[5], paddingTop: spacing[5] },
  hero: { paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[4] },
  brandCard: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.brandBrown, borderRadius: 20, padding: spacing[4] },
  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.marigold, borderWidth: 3, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.white },
  name: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.white },
  heroStatRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  ratingNum: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.white },
  ratingSub: { fontFamily: 'Inter', fontSize: 13, color: 'rgba(255,255,255,0.65)', flexShrink: 1 },
  roles: { gap: 6, alignItems: 'flex-end' },
  rolePill: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  rolePillText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.white },
  tiles: { flexDirection: 'row', gap: spacing[3], marginTop: spacing[3] },
  tile: { flex: 1, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.borderLight, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  tileValue: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  tileLabel: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 2 },
  section: { marginBottom: spacing[2] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, paddingHorizontal: spacing[5] + 4, paddingTop: spacing[3], paddingBottom: spacing[2] },
  sectionCard: { marginHorizontal: spacing[5], backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: 18, overflow: 'hidden' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], marginHorizontal: spacing[5], marginTop: spacing[5], borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.error, paddingVertical: spacing[4] },
  logoutText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.error },
  version: { textAlign: 'center', fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[4] },
});
