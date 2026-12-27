import React, { memo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { formatPetAge, type Pet } from '@wag/shared-types';
import { Appear, Bone, Bones, Icon, Loaded, PetAvatar, Press } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../src/lib/api';
import { useCached } from '../../src/lib/cached';

type ChipTone = 'good' | 'warn' | 'neutral';

const TONE_BY_STATE: Record<string, ChipTone> = {
  up_to_date: 'good',
  due_soon: 'warn',
  overdue: 'warn',
  not_vaccinated_yet: 'neutral',
  no_records: 'neutral',
};

/** The family list, per the prototype: each pet with its vaccination state and number of visits. */
export default function PetsScreen() {
  // Asked again whenever the tab comes into view (a pet may have been added, edited or removed elsewhere).
  const { data: pets, loading, failed, refresh: load } = useCached<Pet[]>('pets', () => wagApi.pets.list(), { persist: true });
  const [refreshing, setRefreshing] = useState(false);
  // The cards rise in one after another only when they are there from the start; otherwise the placeholder melts into them.
  const [entrance] = useState(!!pets);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const count = pets?.length ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.marigold} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Pets</Text>
            <Loaded ready={!!pets} placeholder={<Text style={styles.sub}> </Text>}>
              <Text style={styles.sub}>{count === 0 ? 'No pets yet' : `${count} in your family`}</Text>
            </Loaded>
          </View>
          <TouchableOpacity style={styles.plus} onPress={() => router.push('/pet/add')} accessibilityLabel="Add a pet">
            <Icon name="plus" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <Loaded ready={!loading} placeholder={<Placeholder />}>
          <View style={styles.cards}>
            {!pets && failed && (
              <TouchableOpacity onPress={load}><Text style={styles.error}>Could not load your pets. Tap to try again.</Text></TouchableOpacity>
            )}
            {(pets ?? []).map((p, i) => (entrance ? <Appear key={p.id} order={i}><PetCard pet={p} /></Appear> : <PetCard key={p.id} pet={p} />))}

            <Press style={styles.addCard} onPress={() => router.push('/pet/add')} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Add a pet">
              <View style={styles.addRing}><Icon name="plus" size={22} color={colors.brandBrown} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>Add a pet</Text>
                <Text style={styles.meta}>Breed, weight, vaccinations and care notes</Text>
              </View>
              <Icon name="chev" size={17} color={colors.textDisabled} />
            </Press>
          </View>
        </Loaded>
      </ScrollView>
    </SafeAreaView>
  );
}

const PetCard = memo(function PetCard({ pet: p }: { pet: Pet }) {
  const age = formatPetAge(p.dateOfBirth);
  const meta = [p.breed, age, p.weightKg ? `${p.weightKg} kg` : null].filter(Boolean).join(' · ');
  const vac = p.vaccination;
  const tone: ChipTone = vac ? TONE_BY_STATE[vac.state] ?? 'neutral' : 'neutral';
  const visits = p.visitCount ?? 0;
  return (
    <Press
      style={styles.card}
      onPress={() => router.push({ pathname: '/pet/[id]', params: { id: p.id } })}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${meta}`}
    >
      <PetAvatar species={p.species} name={p.name} imageUrl={resolveMediaUrl(p.avatarUrl)} size={58} ringState="idle" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
        <View style={styles.chips}>
          {vac && (
            <View style={[styles.chip, tone === 'good' && styles.chipGood, tone === 'warn' && styles.chipWarn, tone === 'neutral' && styles.chipNeutral]}>
              <Text style={[styles.chipText, tone === 'good' && styles.chipTextGood, tone === 'warn' && styles.chipTextWarn, tone === 'neutral' && styles.chipTextNeutral]}>{vac.label}</Text>
            </View>
          )}
          <View style={[styles.chip, styles.chipOutline]}>
            <Text style={[styles.chipText, styles.chipTextNeutral]}>{visits} visit{visits === 1 ? '' : 's'}</Text>
          </View>
        </View>
      </View>
      <Icon name="chev" size={17} color={colors.textDisabled} />
    </Press>
  );
});

const Placeholder = () => (
  <Bones what="your pets" style={styles.cards}>
    {[0, 1].map((i) => (
      <View key={i} style={styles.card}>
        <Bone w={58} h={58} r={29} />
        <View style={{ flex: 1 }}>
          <Bone w="45%" h={15} style={{ marginVertical: 3 }} />
          <Bone w="75%" h={11} style={{ marginTop: 5, marginBottom: 2 }} />
          <View style={styles.chips}><Bone w={92} h={26} r={13} /><Bone w={62} h={26} r={13} /></View>
        </View>
      </View>
    ))}
  </Bones>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[10], gap: spacing[3] },
  cards: { gap: spacing[3] },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing[2] },
  title: { fontFamily: 'PlusJakartaSans-ExtraBold', fontSize: 30, color: colors.textPrimary },
  sub: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: 2 },
  plus: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: 'Inter', fontSize: 14, color: colors.error, textAlign: 'center', marginTop: spacing[6] },

  card: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4] },
  name: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  meta: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[2] },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  chipGood: { backgroundColor: colors.successLight },
  chipWarn: { backgroundColor: colors.marigoldBg },
  chipNeutral: { backgroundColor: colors.biscuitLight },
  chipOutline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderMedium },
  chipText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700' },
  chipTextGood: { color: colors.success },
  chipTextWarn: { color: colors.marigoldDark },
  chipTextNeutral: { color: colors.textSecondary },

  addCard: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], borderRadius: radii.xl, borderWidth: 2, borderColor: colors.borderMedium, borderStyle: 'dashed', padding: spacing[4] },
  addRing: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: colors.borderMedium, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
