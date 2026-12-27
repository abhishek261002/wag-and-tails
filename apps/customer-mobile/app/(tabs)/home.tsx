import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  RefreshControl, Alert, Animated, Easing,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { PetAvatar, Card, Icon, inr, Appear, Bone, Bones, Loaded, Press, useCartCount } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { peekCached, putCached, useCached, warmCached } from '../../src/lib/cached';
import type { Pet, GroomingBooking, WalkingBooking } from '@wag/shared-types';
import { format } from 'date-fns';
import { HomeNotifications, refreshHomeNotifications } from '../../src/components/HomeNotifications';
import { ProductCarousel, refreshHomeProducts } from '../../src/components/ProductCarousel';
import { VaccinationPopup } from '../../src/components/VaccinationPopup';
import { TextBone } from '../../src/components/TextBone';
import { useActiveServices } from '../../src/hooks/useActiveServices';
import { useBackOnline } from '../../src/hooks/useBackOnline';
import { reduceMotion } from '../../src/hooks/useReduceMotion';
import { cart } from '../../src/store/cart';
import { ActiveServicesBanner } from '../../src/components/ActiveServicesBanner';
import { useBookingStore } from '../../src/store/booking.store';

type AnyBooking = GroomingBooking | WalkingBooking;

const NO_PETS: Pet[] = [];
const LIVE_STATUSES = ['partner_on_the_way', 'arrived', 'in_progress'];

const pastKey = (petId: string) => `bookings:completed:6:${petId}`;
const getPast = (petId: string) => wagApi.bookings.list({ page: 1, pageSize: 6, status: 'completed', petId });
/** Only whether "Book again" was there last time, so its room is kept while it loads. */
const HAD_PAST_KEY = 'home:book-again';

export default function HomeScreen() {
  const petsQ = useCached<Pet[]>('pets', () => wagApi.pets.list(), { persist: true });
  const meQ = useCached<any>('me', () => wagApi.client.get('/users/me'), { persist: true });
  const active = useActiveServices();
  const cartCount = useCartCount(cart);
  const { updateGroomingDraft, updateWalkDraft } = useBookingStore();
  const [chosenPetId, setChosenPetId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // True only once the server has actually answered: an empty list then really means "no pets yet".
  const petsKnown = petsQ.data !== undefined;
  const pets = petsQ.data ?? NO_PETS;
  const noPets = petsKnown && pets.length === 0;
  // The chosen pet while it still exists; a removed pet hands the selection to the first one left.
  const pet = pets.find((p) => p.id === chosenPetId) ?? pets[0] ?? null;

  // The cart may have changed in the store.
  useFocusEffect(useCallback(() => { cart.refresh().catch(() => {}); }, []));

  const petId = pet?.id;
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      petsQ.refresh(), meQ.refresh(), active.refresh(), refreshHomeNotifications(), refreshHomeProducts(),
      petId ? warmCached(pastKey(petId), () => getPast(petId)) : null,
    ]);
    setRefreshing(false);
  }, [petsQ.refresh, meQ.refresh, active.refresh, petId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill the screen in by itself once the connection returns.
  useBackOnline(() => { petsQ.refresh(); meQ.refresh(); active.refresh(); });

  // The other pets' past services are fetched quietly once the page has settled, so choosing a pet answers at once.
  useEffect(() => {
    if (pets.length < 2) return;
    const t = setTimeout(() => {
      pets.slice(0, 6).forEach((p) => { if (peekCached(pastKey(p.id)) === undefined) warmCached(pastKey(p.id), () => getPast(p.id)); });
    }, 1500);
    return () => clearTimeout(t);
  }, [pets]);

  // Which pets have a service going on right now. The same object while nothing changed, so the row is not redrawn by the 12 s check.
  const liveKey = JSON.stringify(pets.map((p) => {
    const b = active.services.find((s) => s.petId === p.id && LIVE_STATUSES.includes(s.status));
    return b ? (b.type === 'walking' ? 'walking' : 'active') : 'idle';
  }));
  const rings = useMemo<string[]>(() => JSON.parse(liveKey), [liveKey]);
  const petPhotos = useMemo(() => Object.fromEntries(pets.map((p) => [p.id, p.avatarUrl])), [pets]);

  // Room for the docked strip. It is given back only while Home is out of sight, so the page never slips under a finger.
  const docked = active.services.length > 0 || cartCount > 0;
  const dockedNow = useRef(docked);
  dockedNow.current = docked;
  const [roomy, setRoomy] = useState(docked);
  if (docked && !roomy) setRoomy(true);
  useFocusEffect(useCallback(() => () => { if (!dockedNow.current) setRoomy(false); }, []));

  // Start a new booking from a past one: same pet, same package (or walk length), then pick a time.
  const rebooking = useRef(false);
  const rebook = async (b: any) => {
    const p = pets.find((x) => x.id === b.petId);
    if (!p || rebooking.current) return;
    rebooking.current = true;
    try {
      if (b.type === 'grooming') {
        const pkgs = await wagApi.bookings.getPackages();
        const pkg = pkgs.find((x) => x.id === b.packageId);
        if (!pkg) { Alert.alert('Package unavailable', 'That package is not offered any more. Please choose another.'); router.push('/booking/grooming/select-package'); return; }
        updateGroomingDraft({ petId: p.id, pet: p, packageId: pkg.id, package: pkg, addOnIds: [], addOns: [], notes: '', scheduledAt: null, discount: 0, couponCode: null, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        router.push('/booking/grooming/select-date-time');
      } else {
        updateWalkDraft({ petId: p.id, pet: p, durationMinutes: ((b.durationMinutes as 30 | 45 | 60) ?? 30), scheduledAt: null, scheduleNow: true, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
        router.push('/booking/walking/schedule');
      }
    } catch {
      Alert.alert('Could not start the booking', 'Please try again.');
    } finally {
      rebooking.current = false;
    }
  };
  const rebookRef = useRef(rebook);
  rebookRef.current = rebook;
  const onRebook = useCallback((b: any) => { rebookRef.current(b); }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, roomy && { paddingBottom: 110 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.marigold} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand-brown hero, matching the prototype's .homehero. Still from the first frame: it is what the opening screen gives way to. */}
        <View style={styles.hero}>
          <Greeting known={meQ.data !== undefined} me={meQ.data} />
          {!noPets && (
            <Loaded ready={petsKnown} placeholder={<PetRowBones />} style={styles.petSwitch}>
              <PetRow pets={pets} rings={rings} selectedId={petId ?? null} onSelect={setChosenPetId} />
            </Loaded>
          )}
        </View>

        <View style={styles.body}>
          {/* Pending and ongoing services live in the banner docked at the bottom, not as cards here. */}
          {noPets && (
            <Card style={styles.emptyPets} onPress={addPet}>
              <Icon name="paw" size={36} color={colors.brandBrown} />
              <Text style={styles.emptyTitle}>Add your first pet</Text>
              <Text style={styles.emptyBody}>Get grooming, walks and more for your furry friend.</Text>
            </Card>
          )}

          {/* The page arrives once, top to bottom. Each part holds its room from the start, so later answers only fill it in. */}
          <Appear style={noPets ? { marginTop: spacing[4] } : undefined}><HomeNotifications /></Appear>
          <Appear order={1}><Services noPets={noPets} /></Appear>
          <Appear order={2}><ProductCarousel /></Appear>
          <Appear order={3}><Offers /></Appear>
          <PetCare about={!petsKnown ? null : pets.length > 1 ? 'Questions about your pets, health and care' : pet ? `Questions about ${pet.name}, health and care` : 'Pet health, food and behaviour questions'} />
          <BookAgain pet={pet} onRebook={onRebook} />
          <TrustAndHelp />
        </View>
      </ScrollView>

      <VaccinationPopup pets={pets} />

      {/* Every pending and ongoing service, and the cart, docked just above the tab bar */}
      <View style={styles.bannerDock} pointerEvents="box-none">
        <ActiveServicesBanner services={active.services} petPhotos={petPhotos} />
      </View>
    </SafeAreaView>
  );
}

const addPet = () => router.push('/pet/add');

/** Good morning, the name and the address. The lines are there before the words are, so the pets below never move. */
const Greeting = React.memo(function Greeting({ known, me }: { known: boolean; me: any }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const address = me?.addresses?.[0] ?? null;
  return (
    <View>
      <Text style={styles.heroGreet}>{greeting}</Text>
      <Loaded
        ready={known}
        placeholder={<Bones what="your details"><TextBone style={styles.heroName} w={130} color={ON_BROWN} /><TextBone style={[styles.heroLocText, { marginTop: spacing[2] }]} w={180} color={ON_BROWN} /></Bones>}
      >
        <Text style={styles.heroName} numberOfLines={1}>{me?.profile?.firstName ?? 'there'}</Text>
        {address && (
          <TouchableOpacity
            style={styles.heroLoc}
            onPress={() => router.push('/account/addresses' as any)}
            accessibilityLabel="Change address"
          >
            <Icon name="pin" size={13} color="rgba(255,255,255,0.72)" />
            <Text style={styles.heroLocText} numberOfLines={1}>
              {address.label} · {address.line1}
            </Text>
            <Icon name="chevD" size={13} color="rgba(255,255,255,0.72)" />
          </TouchableOpacity>
        )}
      </Loaded>
    </View>
  );
});

const PetRow = React.memo(function PetRow({ pets, rings, selectedId, onSelect }: { pets: Pet[]; rings: string[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[4] }}>
      {pets.map((p, i) => (
        <TouchableOpacity key={p.id} style={styles.petItem} onPress={() => onSelect(p.id)}>
          <PetAvatar species={p.species} name={p.name} imageUrl={resolveMediaUrl(p.avatarUrl)} size={62} ringState={(rings[i] ?? 'idle') as any} />
          <Text style={[styles.petLabel, p.id === selectedId && styles.petLabelActive]} numberOfLines={1}>{p.name}</Text>
        </TouchableOpacity>
      ))}
      <TouchableOpacity style={styles.petItem} onPress={addPet}>
        <View style={styles.addRing}><Text style={{ fontSize: 20, color: 'rgba(255,255,255,0.7)' }}>+</Text></View>
        <Text style={styles.petLabelAdd}>Add pet</Text>
      </TouchableOpacity>
    </ScrollView>
  );
});

const PetRowBones = () => (
  <Bones what="your pets" style={{ flexDirection: 'row', gap: spacing[4] }}>
    {[0, 1].map((i) => (
      <View key={i} style={styles.petItem}>
        <Bone w={62} h={62} r={31} style={{ backgroundColor: ON_BROWN }} />
        <TextBone style={styles.petLabel} w={40} color={ON_BROWN} />
      </View>
    ))}
  </Bones>
);

const Services = React.memo(function Services({ noPets }: { noPets: boolean }) {
  const startGroom = () => router.push(noPets ? '/pet/add' : '/booking/grooming/select-pet');
  const startWalk = () => router.push(noPets ? '/pet/add' : '/booking/walking/select-dog');
  return (
    <>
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
    </>
  );
});

const Offers = React.memo(function Offers() {
  return (
    <Press style={styles.promo} onPress={() => router.push('/account/offers')} activeOpacity={0.9}>
      <View style={{ flex: 1 }}>
        <Text style={styles.promoTitle}>Offers for you</Text>
        <Text style={styles.promoSub}>See the coupons you can use on your next booking</Text>
      </View>
      <View style={styles.promoCode}><Text style={styles.promoCodeText}>View</Text></View>
    </Press>
  );
});

/** Pet care: one light-blue card for everything health related (Dr. Woof, insurance, blood tests) */
const PetCare = React.memo(function PetCare({ about }: { /** null while the pets are not known yet. */ about: string | null }) {
  return (
    <>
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
            {about ? <Text style={styles.careSub}>{about}</Text> : <TextBone style={styles.careSub} w="70%" />}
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
    </>
  );
});

/**
 * Book again: the chosen pet's past services. Choosing another pet swaps the cards softly in place; if that pet's are
 * still on their way, the ones on screen stay, faded, until they are here.
 */
const BookAgain = React.memo(function BookAgain({ pet, onRebook }: { pet: Pet | null; onRebook: (b: any) => void }) {
  const { data, failed } = useCached(pet ? pastKey(pet.id) : null, () => getPast(pet!.id));
  const kept = useRef<{ pet: Pet; list: AnyBooking[] } | null>(null);
  if (!pet) kept.current = null;
  else if (data) kept.current = { pet, list: data.data ?? [] };
  else if (failed) kept.current = { pet, list: [] };
  const shown = kept.current;
  const shownId = shown?.pet.id;
  const behind = !!shown && shownId !== pet?.id;

  useEffect(() => { if (data) putCached(HAD_PAST_KEY, (data.data ?? []).length > 0, true); }, [data]);

  const v = useRef(new Animated.Value(1)).current;
  const lastId = useRef(shownId);
  useLayoutEffect(() => {
    const swapped = !!lastId.current && !!shownId && lastId.current !== shownId;
    lastId.current = shownId;
    if (reduceMotion()) { v.setValue(behind ? 0.45 : 1); return; }
    if (swapped) v.setValue(0.45);
    Animated.timing(v, { toValue: behind ? 0.45 : 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [shownId, behind, v]);

  // Room is kept only if there was something here last time; a new customer's page has no hole in it.
  const waitFor = !shown && peekCached<boolean>(HAD_PAST_KEY) === true;
  return (
    <Loaded ready={!!shown} placeholder={waitFor ? <PastBones /> : null}>
      {shown && shown.list.length > 0 && (
        <Animated.View style={{ opacity: v }} pointerEvents={behind ? 'none' : 'auto'}>
          <View style={styles.sectionHeadRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Book again</Text>
              <Text style={styles.sectionSub}>Past services for {shown.pet.name}</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/(tabs)/bookings' as any)} accessibilityLabel="See all bookings">
              <Text style={styles.seeAll}>See all</Text>
            </TouchableOpacity>
          </View>
          <ScrollView key={shownId} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[3] }}>
            {shown.list.map((b) => (
              <Press
                key={b.id}
                style={styles.rebookCard}
                onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
                activeOpacity={0.85}
              >
                <View style={styles.rebookTop}>
                  <PetAvatar species={shown.pet.species} name={b.petName} imageUrl={resolveMediaUrl(shown.pet.avatarUrl)} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rebookTitle} numberOfLines={1}>{b.type === 'grooming' ? (b as any).packageName ?? 'Grooming' : `${(b as any).durationMinutes ?? 30} min walk`}</Text>
                    <Text style={styles.rebookSub} numberOfLines={1}>{b.petName} · {format(new Date((b as any).scheduledAt ?? (b as any).createdAt), 'dd MMM')}</Text>
                  </View>
                </View>
                <View style={styles.rebookBottom}>
                  <Text style={styles.rebookPrice}>{inr(Number((b as any).total ?? 0))}</Text>
                  <TouchableOpacity style={styles.rebookBadge} onPress={() => onRebook(b)} accessibilityLabel="Rebook">
                    <Text style={styles.rebookBadgeText}>Rebook</Text>
                  </TouchableOpacity>
                </View>
              </Press>
            ))}
          </ScrollView>
        </Animated.View>
      )}
    </Loaded>
  );
});

const PastBones = () => (
  <Bones what="past services">
    <View style={styles.sectionHeadRow}>
      <View style={{ flex: 1 }}><TextBone style={styles.sectionTitle} w={100} /><TextBone style={styles.sectionSub} w={160} /></View>
    </View>
    <View style={{ flexDirection: 'row', gap: spacing[3], overflow: 'hidden' }}>
      {[0, 1].map((i) => (
        <View key={i} style={styles.rebookCard}>
          <View style={styles.rebookTop}>
            <Bone w={44} h={44} r={22} />
            <View style={{ flex: 1 }}><TextBone style={styles.rebookTitle} w="80%" /><TextBone style={styles.rebookSub} w="60%" /></View>
          </View>
          <View style={styles.rebookBottom}>
            <TextBone style={styles.rebookPrice} w={60} />
            <View style={styles.rebookBadge}><TextBone style={styles.rebookBadgeText} w={48} /></View>
          </View>
        </View>
      ))}
    </View>
  </Bones>
);

const TrustAndHelp = React.memo(function TrustAndHelp() {
  return (
    <>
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
    </>
  );
});

function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSub}>{sub}</Text>
    </View>
  );
}

/** Placeholder bars on the brown hero. */
const ON_BROWN = 'rgba(255,255,255,0.16)';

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
