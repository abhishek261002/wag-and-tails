import React, { useEffect, useState, useCallback, useSyncExternalStore } from 'react';
import { connectivity } from '@wag/api-client';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Alert,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PetAvatar, Card, Icon, inr, Appear, Press } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import type { Pet, GroomingBooking, WalkingBooking } from '@wag/shared-types';
import { format } from 'date-fns';
import { HomeNotifications } from '../../src/components/HomeNotifications';
import { ProductCarousel } from '../../src/components/ProductCarousel';
import { VaccinationPopup } from '../../src/components/VaccinationPopup';
import { useActiveServices } from '../../src/hooks/useActiveServices';
import { useCartCount } from '@wag/ui-mobile';
import { cart } from '../../src/store/cart';
import { ActiveServicesBanner } from '../../src/components/ActiveServicesBanner';
import { useBookingStore } from '../../src/store/booking.store';

type AnyBooking = GroomingBooking | WalkingBooking;

export default function HomeScreen() {
  const [pets, setPets] = useState<Pet[]>([]);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);
  const active = useActiveServices();
  const cartCount = useCartCount(cart);
  // The cart may have changed in the store.
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));
  const { updateGroomingDraft, updateWalkDraft } = useBookingStore();
  const [pastBookings, setPastBookings] = useState<AnyBooking[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // True only once the server has actually answered: an empty list then really means "no pets yet".
  const [petsKnown, setPetsKnown] = useState(false);
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.isOffline);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const load = useCallback(async () => {
    try {
      const [petsData, me] = await Promise.all([
        wagApi.pets.list(),
        wagApi.client.get('/users/me').catch(() => null),
      ]);
      setPets(petsData);
      setPetsKnown(true);
      setProfile(me);
      // Keep the chosen pet while it still exists; a removed pet hands the selection to the first one left.
      setSelectedPetId((cur) => (petsData.some((p) => p.id === cur) ? cur : petsData[0]?.id ?? null));
      active.refresh();
    } catch {
      // The app-wide offline notice explains a missing connection.
    } finally {
      setLoaded(true);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Past services for whichever pet is selected ("Book again").
  useEffect(() => {
    if (!selectedPetId) { setPastBookings([]); return; }
    let cancelled = false;
    wagApi.bookings.list({ page: 1, pageSize: 6, status: 'completed', petId: selectedPetId })
      .then((r) => { if (!cancelled) setPastBookings(r.data ?? []); })
      .catch(() => { if (!cancelled) setPastBookings([]); });
    return () => { cancelled = true; };
  }, [selectedPetId]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Reload whenever Home comes into view: a pet or address may have been added, edited or removed elsewhere.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Fill the screen in by itself once the connection returns.
  useEffect(() => {
    if (!offline && loaded && !petsKnown) load();
  }, [offline]); // eslint-disable-line react-hooks/exhaustive-deps

  const pet = pets.find((p) => p.id === selectedPetId) ?? pets[0] ?? null;
  const firstName = profile?.profile?.firstName ?? (petsKnown ? 'there' : '');
  const defaultAddress = profile?.addresses?.[0] ?? null;
  const noPets = petsKnown && pets.length === 0;
  const startGroom = () => router.push(noPets ? '/pet/add' : '/booking/grooming/select-pet');
  const startWalk = () => router.push(noPets ? '/pet/add' : '/booking/walking/select-dog');

  // Start a new booking from a past one: same pet, same package (or walk length), then pick a time.
  const rebook = async (b: any) => {
    const p = pets.find((x) => x.id === b.petId);
    if (!p) return;
    try {
      if (b.type === 'grooming') {
        const pkgs = await wagApi.bookings.getPackages();
        const pkg = pkgs.find((x) => x.id === b.packageId);
        if (!pkg) { Alert.alert('Package unavailable', 'That package is not offered any more. Please choose another.'); router.push('/booking/grooming/select-package'); return; }
        updateGroomingDraft({ petId: p.id, pet: p, packageId: pkg.id, package: pkg, addOnIds: [], addOns: [], scheduledAt: null, discount: 0, couponCode: null, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        router.push('/booking/grooming/select-date-time');
      } else {
        updateWalkDraft({ petId: p.id, pet: p, durationMinutes: ((b.durationMinutes as 30 | 45 | 60) ?? 30), scheduledAt: null, scheduleNow: true, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        router.push('/booking/walking/schedule');
      }
    } catch {
      Alert.alert('Could not start the booking', 'Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, (active.services.length > 0 || cartCount > 0) && { paddingBottom: 110 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.marigold} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand-brown hero, matching the prototype's .homehero */}
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.heroGreet}>{greeting}</Text>
              <Text style={styles.heroName} numberOfLines={1}>{firstName}</Text>
              {defaultAddress && (
                <TouchableOpacity
                  style={styles.heroLoc}
                  onPress={() => router.push('/account/addresses' as any)}
                  accessibilityLabel="Change address"
                >
                  <Icon name="pin" size={13} color="rgba(255,255,255,0.72)" />
                  <Text style={styles.heroLocText} numberOfLines={1}>
                    {defaultAddress.label} · {defaultAddress.line1}
                  </Text>
                  <Icon name="chevD" size={13} color="rgba(255,255,255,0.72)" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {pets.length > 0 && (
            <Appear>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.petSwitch} contentContainerStyle={{ gap: spacing[4] }}>
              {pets.map((p) => {
                const liveForPet = active.services.find((b) => b.petId === p.id && LIVE_STATUSES.includes(b.status));
                const ringState = liveForPet ? (liveForPet.type === 'walking' ? 'walking' : 'active') : 'idle';
                return (
                  <TouchableOpacity key={p.id} style={styles.petItem} onPress={() => setSelectedPetId(p.id)}>
                    <PetAvatar species={p.species} name={p.name} imageUrl={resolveMediaUrl(p.avatarUrl)} size={62} ringState={ringState as any} />
                    <Text style={[styles.petLabel, p.id === selectedPetId && styles.petLabelActive]} numberOfLines={1}>{p.name}</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity style={styles.petItem} onPress={() => router.push('/pet/add')}>
                <View style={styles.addRing}><Text style={{ fontSize: 20, color: 'rgba(255,255,255,0.7)' }}>+</Text></View>
                <Text style={styles.petLabelAdd}>Add pet</Text>
              </TouchableOpacity>
            </ScrollView>
            </Appear>
          )}
        </View>

        <View style={styles.body}>
          {/* Pending and ongoing services live in the banner docked at the bottom, not as cards here. */}
          {noPets && (
            <Card style={styles.emptyPets} onPress={() => router.push('/pet/add')}>
              <Icon name="paw" size={36} color={colors.brandBrown} />
              <Text style={styles.emptyTitle}>Add your first pet</Text>
              <Text style={styles.emptyBody}>Get grooming, walks and more for your furry friend.</Text>
            </Card>
          )}

          <View style={pets.length === 0 ? { marginTop: spacing[4] } : undefined}>
            <HomeNotifications />
          </View>

          {/* Book a service */}
          <Appear order={1}>
          <SectionHead title="Book a service" sub="At your home, 7 days a week" />
          <View style={styles.svcRow}>
            <Press style={[styles.svcCard, styles.svcGroom]} onPress={startGroom} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="Book grooming">
              <View style={styles.svcTop}>
                <Icon name="scissors" size={20} color={colors.white} />
                <Text style={styles.svcTitle}>Grooming</Text>
              </View>
              <View style={styles.svcCtaRow}>
                <Text style={styles.svcCta}>Book now</Text>
                <Icon name="chev" size={12} color={colors.white} />
              </View>
            </Press>
            <Press style={[styles.svcCard, styles.svcWalk]} onPress={startWalk} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="Book dog walking">
              <View style={styles.svcTop}>
                <Icon name="paw" size={20} color={colors.brandBrown} />
                <Text style={[styles.svcTitle, styles.svcTitleDark]}>Dog walking</Text>
              </View>
              <View style={styles.svcCtaRow}>
                <Text style={[styles.svcCta, styles.svcCtaDark]}>Book now</Text>
                <Icon name="chev" size={12} color={colors.brandBrown} />
              </View>
            </Press>
          </View>

          </Appear>

          <ProductCarousel />

          {/* Promo banner */}
          <Appear order={3}>
          <Press style={styles.promo} onPress={() => router.push('/account/offers')} activeOpacity={0.9}>
            <View style={{ flex: 1 }}>
              <Text style={styles.promoTitle}>Offers for you</Text>
              <Text style={styles.promoSub}>See the coupons you can use on your next booking</Text>
            </View>
            <View style={styles.promoCode}><Text style={styles.promoCodeText}>View</Text></View>
          </Press>

          </Appear>

          {/* Pet care: one light-blue card for everything health related (Dr. Woof, insurance, blood tests) */}
          <View style={styles.careHead}>
            <Text style={styles.sectionTitle}>Pet care</Text>
            <Text style={styles.sectionSub}>Health advice, cover and check-ups</Text>
          </View>
          <View style={styles.careCard}>
            <TouchableOpacity
              style={styles.careRow}
              onPress={() => router.push('/dr-woof' as any)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Ask Dr. Woof, the pet care assistant"
            >
              <View style={styles.careIcon}><Icon name="spark" size={19} color={colors.info} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.careTitle}>Ask Dr. Woof</Text>
                <Text style={styles.careSub}>{pets.length > 1 ? 'Questions about your pets, health and care' : pet ? `Questions about ${pet.name}, health and care` : 'Pet health, food and behaviour questions'}</Text>
              </View>
              <Icon name="chev" size={17} color={colors.info} />
            </TouchableOpacity>

            <View style={styles.careDivider} />

            <TouchableOpacity
              style={styles.careRow}
              onPress={() => router.push('/insurance' as any)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Pet insurance. Get a quote"
            >
              <View style={styles.careIcon}><Icon name="umbrella" size={19} color={colors.info} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.careTitle}>Pet insurance</Text>
                <Text style={styles.careSub}>Cover vet bills. Get a free quote in 2 minutes</Text>
              </View>
              <Icon name="chev" size={17} color={colors.info} />
            </TouchableOpacity>

            <View style={styles.careDivider} />

            <View style={styles.careRow} accessible accessibilityLabel="Blood tests at home, coming soon">
              <View style={styles.careIcon}><Icon name="syringe" size={19} color={colors.info} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.careTitle}>Blood tests at home</Text>
                <Text style={styles.careSub}>Sample collection at your doorstep</Text>
              </View>
              <View style={styles.soonPill}><Text style={styles.soonPillText}>COMING SOON</Text></View>
            </View>
          </View>

          {/* Book again: this pet's past services */}
          {pet && pastBookings.length > 0 && (
            <>
              <View style={styles.sectionHeadRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Book again</Text>
                  <Text style={styles.sectionSub}>Past services for {pet.name}</Text>
                </View>
                <TouchableOpacity onPress={() => router.push('/(tabs)/bookings' as any)} accessibilityLabel="See all bookings">
                  <Text style={styles.seeAll}>See all</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[3] }}>
                {pastBookings.map((b) => (
                  <Press
                    key={b.id}
                    style={styles.rebookCard}
                    onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
                    activeOpacity={0.85}
                  >
                    <View style={styles.rebookTop}>
                      <PetAvatar species={pet.species} name={b.petName} imageUrl={resolveMediaUrl(pet.avatarUrl)} size={44} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.rebookTitle} numberOfLines={1}>{b.type === 'grooming' ? (b as any).packageName ?? 'Grooming' : `${(b as any).durationMinutes ?? 30} min walk`}</Text>
                        <Text style={styles.rebookSub} numberOfLines={1}>{b.petName} · {format(new Date((b as any).scheduledAt ?? (b as any).createdAt), 'dd MMM')}</Text>
                      </View>
                    </View>
                    <View style={styles.rebookBottom}>
                      <Text style={styles.rebookPrice}>{inr(Number((b as any).total ?? 0))}</Text>
                      <TouchableOpacity style={styles.rebookBadge} onPress={() => rebook(b)} accessibilityLabel="Rebook">
                        <Text style={styles.rebookBadgeText}>Rebook</Text>
                      </TouchableOpacity>
                    </View>
                  </Press>
                ))}
              </ScrollView>
            </>
          )}

          {/* Trust card: dark so it stands out from the light cards around it */}
          <View style={styles.trustCard}>
            <View style={styles.trustRow}>
              <View style={styles.trustIcon}><Icon name="shield" size={22} color={colors.brandBrown} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.trustTitle}>Every partner is verified</Text>
                <Text style={styles.trustSub}>ID checked, police verified and trained on handling anxious dogs.</Text>
              </View>
            </View>
          </View>

          <TouchableOpacity style={styles.helpRow} onPress={() => router.push('/support')}>
            <View style={styles.helpIconBox}><Icon name="help" size={19} color={colors.brandBrown} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.helpTitle}>Help & support</Text>
              <Text style={styles.helpSub}>FAQs, booking issues, contact us</Text>
            </View>
            <Icon name="chev" size={17} color={colors.textDisabled} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      <VaccinationPopup pets={pets} />

      {/* Every pending and ongoing service, and the cart, docked just above the tab bar */}
      {(active.services.length > 0 || cartCount > 0) && (
        <View style={styles.bannerDock} pointerEvents="box-none">
          <ActiveServicesBanner services={active.services} petPhotos={Object.fromEntries(pets.map((p) => [p.id, p.avatarUrl]))} />
        </View>
      )}
    </SafeAreaView>
  );
}

function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSub}>{sub}</Text>
    </View>
  );
}

function Metric({ v, k, onPress }: { v: string; k: string; onPress?: () => void }) {
  return (
    <TouchableOpacity style={styles.metric} onPress={onPress} disabled={!onPress} activeOpacity={0.8} accessibilityRole={onPress ? 'button' : undefined}>
      <Text style={styles.metricV}>{v}</Text>
      <Text style={styles.metricK}>{k}</Text>
    </TouchableOpacity>
  );
}

const LIVE_STATUSES = ['partner_on_the_way', 'arrived', 'in_progress'];

const styles = StyleSheet.create({
  bannerDock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  safe: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingBottom: spacing[10] },

  hero: { backgroundColor: colors.brandBrown, paddingHorizontal: spacing[5], paddingTop: spacing[2], paddingBottom: spacing[6] },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start' },
  heroGreet: { fontFamily: 'Inter', fontSize: 12.5, color: 'rgba(255,255,255,0.62)' },
  heroName: { fontFamily: 'PlusJakartaSans-ExtraBold', fontSize: 23, fontWeight: '800', color: colors.white, marginTop: 2, letterSpacing: -0.4 },
  heroLoc: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing[2], alignSelf: 'flex-start' },
  heroLocText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '500', color: 'rgba(255,255,255,0.72)', maxWidth: 200 },
  petSwitch: { marginTop: spacing[4] },
  petItem: { alignItems: 'center', width: 66 },
  petLabel: { fontFamily: 'Inter', fontSize: 11.5, fontWeight: '600', marginTop: spacing[2], color: 'rgba(255,255,255,0.62)' },
  petLabelActive: { color: colors.white },
  petLabelAdd: { fontFamily: 'Inter', fontSize: 11.5, fontWeight: '600', marginTop: spacing[2], color: 'rgba(255,255,255,0.55)' },
  addRing: { width: 62, height: 62, borderRadius: 999, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },

  body: { paddingHorizontal: spacing[5], marginTop: -16 },
  emptyPets: { alignItems: 'center', paddingVertical: spacing[7] },
  emptyTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginTop: spacing[3] },
  emptyBody: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing[1] },

  liveCard: { padding: spacing[4] },
  liveTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[3] },
  eyebrow: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: colors.textMuted },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.marigoldMid, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.white },
  livePillText: { color: colors.white, fontSize: 10.5, fontWeight: '700' },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  liveTitle: { fontFamily: 'Inter', fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },
  liveSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  miniBtn: { backgroundColor: colors.brandBrown, borderRadius: radii.sm, paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  miniBtnText: { color: colors.white, fontFamily: 'Inter', fontSize: 12.5, fontWeight: '700' },

  sectionHead: { marginTop: spacing[6], marginBottom: spacing[3] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.25 },
  sectionSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 2 },

  svcRow: { flexDirection: 'row', gap: spacing[3] },
  svcCard: { flex: 1, borderRadius: radii.lg, paddingHorizontal: spacing[4], paddingVertical: spacing[3], minHeight: 78, justifyContent: 'space-between', gap: spacing[2] },
  svcTop: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  svcGroom: { backgroundColor: colors.brandBrownSecondary },
  svcWalk: { backgroundColor: colors.biscuitLight },
  svcTitle: { fontFamily: 'Inter', fontSize: 15.5, fontWeight: '800', color: colors.white, letterSpacing: -0.3 },
  svcTitleDark: { color: colors.brand800 ?? colors.textPrimary },
  svcCtaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  svcCta: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.white },
  svcCtaDark: { color: colors.brandBrown },

  promo: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.marigoldMid, borderRadius: radii.lg, padding: spacing[4], marginTop: spacing[4] },
  promoTitle: { fontFamily: 'Inter', fontSize: 14.5, fontWeight: '700', color: colors.white },
  promoSub: { fontFamily: 'Inter', fontSize: 11.5, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  promoCode: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: radii.xs, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', borderStyle: 'dashed', paddingHorizontal: 10, paddingVertical: 5 },
  promoCodeText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', color: colors.white, letterSpacing: 0.5 },


  sectionHeadRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing[5], marginBottom: spacing[3] },
  seeAll: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.marigoldDark },
  rebookCard: { width: 236, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, padding: spacing[4], gap: spacing[3] },
  rebookTop: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  rebookSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  rebookBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rebookPrice: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  rebookTitle: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  rebookBadge: { backgroundColor: colors.biscuitLight, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  rebookBadgeText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '800', color: colors.brandBrown },

  trustCard: { backgroundColor: colors.brandBrown, borderRadius: radii.xl, marginTop: spacing[6], padding: spacing[5] },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], marginBottom: spacing[5] },
  trustIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.marigold, alignItems: 'center', justifyContent: 'center' },
  trustTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.white },
  trustSub: { fontFamily: 'Inter', fontSize: 12.5, color: 'rgba(255,255,255,0.78)', marginTop: 3, lineHeight: 18 },
  metrics: { flexDirection: 'row', gap: spacing[2] },
  metric: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: radii.md, paddingVertical: spacing[3], paddingHorizontal: 2, alignItems: 'center', gap: 3 },
  metricV: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.marigold },
  metricK: { fontFamily: 'Inter', fontSize: 9.5, fontWeight: '700', textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', textAlign: 'center' },

  helpRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[5] },
  helpIconBox: { width: 38, height: 38, borderRadius: radii.sm, backgroundColor: colors.biscuitLighter, alignItems: 'center', justifyContent: 'center' },
  helpTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  careHead: { marginTop: spacing[6], marginBottom: spacing[3] },
  careCard: { backgroundColor: colors.infoLight, borderWidth: 1, borderColor: '#CFE1EE', borderRadius: radii.xl, paddingHorizontal: spacing[4] },
  careRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[4] },
  careIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  careTitle: { fontFamily: 'Inter', fontSize: 14.5, fontWeight: '800', color: colors.textPrimary },
  careSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },
  careDivider: { height: 1, backgroundColor: '#CFE1EE' },
  soonPill: { backgroundColor: colors.info, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  soonPillText: { fontFamily: 'Inter', fontSize: 9.5, fontWeight: '800', color: colors.white, letterSpacing: 0.5 },
  helpSub: { fontFamily: 'Inter', fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
});
