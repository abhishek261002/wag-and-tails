import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Image } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { Icon, RowItem } from '@wag/ui-mobile';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { useAuthStore } from '../../src/store/auth.store';
import { useBookingConfig } from '../../src/lib/website';

export default function AccountScreen() {
  const [profile, setProfile] = useState<any>(null);
  const [petCount, setPetCount] = useState(0);
  const { clearTokens } = useAuthStore();
  const cfg = useBookingConfig();
  const [points, setPoints] = useState<number | null>(null);
  // null (shown as a dash) until the server answers, so a number on a tile is never a guess.
  const [offers, setOffers] = useState<number | null>(null);
  const [unread, setUnread] = useState<number | null>(null);

  // Reload whenever the tab is shown, so a name or photo changed on the profile screen appears straight away.
  useFocusEffect(useCallback(() => {
    wagApi.client.get('/users/me').then((d) => setProfile(d)).catch(() => {});
    wagApi.pets.list().then((p) => setPetCount(p.length)).catch(() => {});
    wagApi.website.rewards().then((r) => setPoints(r.connected ? r.points : null)).catch(() => {});
    // The same list the Offers screen shows.
    wagApi.client.get<any[]>('/coupons/active').then((c) => setOffers(c.length)).catch(() => {});
    wagApi.client.get<{ count: number }>('/notifications/unread-count').then((r) => setUnread(r.count)).catch(() => {});
  }, []));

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
  const addressCount = profile?.addresses?.length ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Account</Text>

        {/* Profile hero — mirrors the prototype's card--brand */}
        <TouchableOpacity style={styles.heroCard} onPress={() => router.push('/account/profile' as any)} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="Edit your personal information">
          <View style={styles.avatar}>
            {profile?.profile?.avatarUrl
              ? <Image source={{ uri: resolveMediaUrl(profile.profile.avatarUrl) ?? undefined }} style={{ width: '100%', height: '100%' }} />
              : <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroName}>{name}</Text>
            <Text style={styles.heroPhone}>{profile?.phone ?? ''}</Text>
            <View style={styles.memberPill}>
              <Text style={styles.memberPillText}>Member</Text>
            </View>
          </View>
          <Icon name="chev" size={18} color="rgba(255,255,255,0.6)" />
        </TouchableOpacity>

        {/* Stat tiles */}
        <View style={styles.statsRow}>
          <StatTile icon="paw" tone="ok" value={String(petCount)} label="Pets" onPress={() => router.push('/(tabs)/pets' as any)} />
          <StatTile icon="gift" tone="accent" value={offers == null ? '–' : String(offers)} label="Offers" onPress={() => router.push('/account/offers')} />
          <StatTile icon="bell" tone="brand" value={unread == null ? '–' : String(unread)} label="New alerts" onPress={() => router.push('/account/notifications')} />
        </View>

        <Section title="Your details">
          <RowItem icon="bag" title="My orders" sub="Store orders and where they are" onPress={() => router.push('/store/orders' as any)} />
          <RowItem icon="user" title="Personal information" sub="Photo, name, email, date of birth" onPress={() => router.push('/account/profile' as any)} />
          <RowItem icon="pin" title="Saved addresses" value={String(addressCount)} onPress={() => router.push('/account/addresses' as any)} />
          <RowItem icon="paw" title="My pets" value={String(petCount)} onPress={() => router.push('/(tabs)/pets' as any)} />
        </Section>

        {cfg?.connected ? (
          <Section title="Rewards & history">
            <RowItem icon="gift" title="Reward points" sub="Same points as on wagandtails.in" value={points != null ? String(points) : undefined} onPress={() => router.push('/account/rewards' as any)} />
            <RowItem icon="cal" title="Website & phone bookings" sub="Bookings made with your number" onPress={() => router.push('/account/website-bookings' as any)} />
            <RowItem icon="alert" title="Complaints" sub="Raise one or check its status" onPress={() => router.push('/account/complaints' as any)} />
          </Section>
        ) : null}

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
