import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Bone, Bones, Icon, Loaded, Photo, RowItem } from '@wag/ui-mobile';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { useCached } from '../../src/lib/cached';
import { useAuthStore } from '../../src/store/auth.store';
import { useBookingConfig } from '../../src/lib/website';

export default function AccountScreen() {
  const { clearTokens } = useAuthStore();
  const cfg = useBookingConfig();
  // Asked again whenever the tab is shown, so a name or photo changed on the profile screen appears straight away.
  const { data: profile, loading } = useCached<any>('me', () => wagApi.client.get('/users/me'), { persist: true });
  const pets = useCached('pets', () => wagApi.pets.list(), { persist: true }).data;
  const rewards = useCached('rewards', () => wagApi.website.rewards()).data;
  const points = rewards?.connected ? rewards.points : null;
  // The same list the Offers screen shows. Unknown numbers are shown as a dash, so a number on a tile is never a guess.
  const offers = useCached<any[]>('offers', () => wagApi.client.get<any[]>('/coupons/active')).data?.length;
  const unread = useCached('notifications:unread', () => wagApi.client.get<{ count: number }>('/notifications/unread-count')).data?.count;

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          await clearTokens();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const name = profile?.profile
    ? `${profile.profile.firstName} ${profile.profile.lastName}`
    : 'My Account';
  const addressCount: number | undefined = profile ? profile.addresses?.length ?? 0 : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Account</Text>

        {/* Profile hero — mirrors the prototype's card--brand */}
        <TouchableOpacity style={styles.heroCard} onPress={() => router.push('/account/profile' as any)} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="Edit your personal information">
          <View style={{ flex: 1 }}>
            <Loaded ready={!loading} placeholder={<HeroPlaceholder />}>
              <View style={styles.heroRow}>
                <View style={styles.avatar}>
                  {profile?.profile?.avatarUrl
                    ? <Photo uri={resolveMediaUrl(profile.profile.avatarUrl)} style={{ width: '100%', height: '100%' }} tint={colors.marigold} fallback={<Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>} />
                    : <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroName}>{name}</Text>
                  <Text style={styles.heroPhone}>{profile?.phone ?? ''}</Text>
                  <View style={styles.memberPill}>
                    <Text style={styles.memberPillText}>Member</Text>
                  </View>
                </View>
              </View>
            </Loaded>
          </View>
          <Icon name="chev" size={18} color="rgba(255,255,255,0.6)" />
        </TouchableOpacity>

        {/* Stat tiles */}
        <View style={styles.statsRow}>
          <StatTile icon="paw" tone="ok" value={pets ? String(pets.length) : '–'} label="Pets" onPress={() => router.push('/(tabs)/pets' as any)} />
          <StatTile icon="gift" tone="accent" value={offers == null ? '–' : String(offers)} label="Offers" onPress={() => router.push('/account/offers')} />
          <StatTile icon="bell" tone="brand" value={unread == null ? '–' : String(unread)} label="New alerts" onPress={() => router.push('/account/notifications')} />
        </View>

        <Section title="Your details">
          <RowItem icon="bag" title="My orders" sub="Store orders and where they are" onPress={() => router.push('/store/orders' as any)} />
          <RowItem icon="user" title="Personal information" sub="Photo, name, email, date of birth" onPress={() => router.push('/account/profile' as any)} />
          <RowItem icon="pin" title="Saved addresses" value={addressCount == null ? undefined : String(addressCount)} onPress={() => router.push('/account/addresses' as any)} />
          <RowItem icon="paw" title="My pets" value={pets ? String(pets.length) : undefined} onPress={() => router.push('/(tabs)/pets' as any)} />
        </Section>

        {/* Whether these exist depends on the website connection: their space is kept until we know, so nothing below moves. */}
        {cfg && !cfg.connected ? null : (
          <Loaded ready={!!cfg} placeholder={<SectionPlaceholder rows={3} />}>
            <Section title="Rewards & history">
              <RowItem icon="gift" title="Reward points" sub="Same points as on wagandtails.in" value={points != null ? String(points) : undefined} onPress={() => router.push('/account/rewards' as any)} />
              <RowItem icon="cal" title="Website & phone bookings" sub="Bookings made with your number" onPress={() => router.push('/account/website-bookings' as any)} />
              <RowItem icon="alert" title="Complaints" sub="Raise one or check its status" onPress={() => router.push('/account/complaints' as any)} />
            </Section>
          </Loaded>
        )}

        <Section title="Preferences">
          <RowItem icon="bell" title="Notifications" sub="Booking updates, offers, reminders" onPress={() => router.push('/account/notifications')} />
          <RowItem icon="globe" title="Language" value="English" chevron={false} />
        </Section>

        <Section title="Support">
          <RowItem icon="help" title="Help & support" sub="FAQs and contact" onPress={() => router.push('/support')} />
          <RowItem icon="heart" title="Our vets" sub="Doctors joining Wag & Tails" onPress={() => router.push('/vets' as any)} />
          <RowItem icon="doc" title="Terms of service" onPress={() => router.push('/legal/terms' as any)} />
          <RowItem icon="shield" title="Privacy policy" onPress={() => router.push('/legal/privacy' as any)} />
        </Section>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} accessibilityRole="button" accessibilityLabel="Log out">
          <Icon name="logout" size={17} color={colors.error} />
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.deleteBtn} onPress={() => router.push('/account/delete' as any)} accessibilityRole="button">
          <Text style={styles.deleteText}>Delete my account</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Wag & Tails v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

const HeroPlaceholder = () => (
  <Bones what="your account" style={styles.heroRow}>
    <Bone w={54} h={54} r={27} style={styles.onBrown} />
    <View style={{ flex: 1 }}>
      <Bone w="60%" h={13} style={{ ...styles.onBrown, marginVertical: 3 }} />
      <Bone w="42%" h={10} style={{ ...styles.onBrown, marginTop: 6, marginBottom: 2 }} />
      <Bone w={66} h={20} r={10} style={{ ...styles.onBrown, marginTop: spacing[2] }} />
    </View>
  </Bones>
);

const SectionPlaceholder = ({ rows }: { rows: number }) => (
  <Bones what="this section" style={styles.section}>
    <View style={{ paddingHorizontal: spacing[5], paddingBottom: spacing[2] }}><Bone w={130} h={11} style={{ marginVertical: 2 }} /></View>
    <View style={styles.sectionCard}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.boneRow}><Bone w={38} h={38} r={radii.sm} /><View style={{ gap: 7 }}><Bone w={150} h={12} /><Bone w={210} h={10} /></View></View>
      ))}
    </View>
  </Bones>
);

function StatTile({ icon, tone, value, label, onPress }: {
  icon: any; tone: 'brand' | 'accent' | 'ok'; value: string; label: string; onPress: () => void;
}) {
  const bg = tone === 'ok' ? colors.successLight : tone === 'accent' ? colors.marigoldBg : colors.biscuitLighter;
  const fg = tone === 'ok' ? colors.success : tone === 'accent' ? colors.marigoldDark : colors.brandBrown;
  return (
    <TouchableOpacity style={styles.statTile} onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.statIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={fg} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingBottom: spacing[12] },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize['2xl'], fontWeight: '800', color: colors.textPrimary, paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[4] },

  heroCard: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.brandBrown, borderRadius: radii.xl, padding: spacing[4], marginHorizontal: spacing[5] },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  onBrown: { backgroundColor: 'rgba(255,255,255,0.22)' },
  boneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], height: 62, paddingHorizontal: spacing[4] },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarText: { fontSize: 22, fontWeight: '800', color: colors.white },
  heroName: { fontFamily: 'Inter', fontSize: 15.5, fontWeight: '700', color: colors.white },
  heroPhone: { fontFamily: 'Inter', fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 3 },
  memberPill: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 3, marginTop: spacing[2] },
  memberPillText: { fontFamily: 'Inter', fontSize: 11, fontWeight: '600', color: colors.white },

  statsRow: { flexDirection: 'row', gap: spacing[3], paddingHorizontal: spacing[5], marginTop: spacing[4] },
  statTile: { flex: 1, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.lg, paddingVertical: spacing[4], alignItems: 'center' },
  statIcon: { width: 34, height: 34, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginTop: spacing[2] },
  statLabel: { fontFamily: 'Inter', fontSize: 10.5, color: colors.textMuted, marginTop: 1 },

  section: { marginTop: spacing[6] },
  sectionTitle: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, paddingHorizontal: spacing[5], paddingBottom: spacing[2] },
  sectionCard: { backgroundColor: colors.white, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderLight },

  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[2], marginHorizontal: spacing[5], marginTop: spacing[6], borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.error, paddingVertical: spacing[4] },
  logoutText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '700', color: colors.error },
  deleteBtn: { alignSelf: 'center', paddingVertical: spacing[4], paddingHorizontal: spacing[5] },
  deleteText: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '600', color: colors.textMuted, textDecorationLine: 'underline' },
  version: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, color: colors.textMuted, textAlign: 'center', marginTop: spacing[5] },
});
