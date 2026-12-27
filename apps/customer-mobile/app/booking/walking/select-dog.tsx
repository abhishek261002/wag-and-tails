import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { PetAvatar, Icon, ListState, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../../src/lib/api';
import { useBookingStore } from '../../../src/store/booking.store';
import { speciesSupportsService, type Pet } from '@wag/shared-types';
import { goBack } from '../../../src/lib/nav';
import { useCached } from '../../../src/lib/cached';

const NONE: Pet[] = [];

export default function WalkSelectDogScreen() {
  const { petId: preselected } = useLocalSearchParams<{ petId?: string }>();
  // Asked again on every return, so a dog added from here shows up straight away.
  const { data, failed, refresh: load } = useCached('pets', () => wagApi.pets.list(), { persist: true });
  const allPets = data ?? NONE;
  const loaded = !!data;
  const { updateWalkDraft } = useBookingStore();

  // Walks are for dogs only; cats can still be booked for grooming.
  const pets = allPets.filter((p) => !p.species || speciesSupportsService(p.species, 'walking'));
  const onlyCats = loaded && allPets.length > 0 && pets.length === 0;

  const select = (pet: Pet) => {
    updateWalkDraft({ petId: pet.id, pet, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null });
    router.push('/booking/walking/select-duration');
  };

  // Opened from a dog's own page: that dog is chosen already. Once only, so Back does not jump forward again.
  const advanced = useRef(false);
  useEffect(() => {
    const dog = preselected && !advanced.current ? pets.find((p) => p.id === preselected) : undefined;
    if (dog) { advanced.current = true; select(dog); }
  }, [preselected, data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Who's going for a walk?</Text>
        <View style={{ width: 50 }} />
      </View>

      <FlatList
        data={pets}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        renderItem={({ item: pet }) => (
          <TouchableOpacity
            style={styles.petRow}
            onPress={() => select(pet)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Select ${pet.name} for walk`}
          >
            <PetAvatar name={pet.name} imageUrl={resolveMediaUrl(pet.avatarUrl)} size={56} ringState="idle" />
            <View style={styles.petInfo}>
              <Text style={styles.petName}>{pet.name}</Text>
              <Text style={styles.petBreed}>{pet.breed} · {pet.size}</Text>
              {pet.temperament && (
                <Text style={styles.temperament} numberOfLines={1}>{pet.temperament}</Text>
              )}
            </View>
            <Icon name="chev" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        ListFooterComponent={
          pets.length > 0 ? (
            <TouchableOpacity style={styles.addRow} onPress={() => router.push('/pet/add')} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Add pet">
              <View style={styles.addCircle}><Icon name="plus" size={22} color={colors.brandBrown} /></View>
              <View style={styles.petInfo}>
                <Text style={styles.petName}>Add pet</Text>
                <Text style={styles.petBreed}>Walks are for dogs only</Text>
              </View>
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          <ListState loading={!loaded} failed={failed && !loaded} onRetry={load} what="your pets">
          <View style={styles.empty}>
            <Icon name="paw" size={40} color={colors.textDisabled} />
            <Text style={styles.emptyText}>
              {onlyCats ? 'Walks are available for dogs only' : 'No dogs added yet'}
            </Text>
            {onlyCats && (
              <Text style={styles.emptySub}>Your cats can be booked for a grooming session instead.</Text>
            )}
            <TouchableOpacity onPress={() => router.push('/pet/add')}>
              <Text style={styles.addPet}>{onlyCats ? 'Add a dog' : 'Add a dog first'}</Text>
            </TouchableOpacity>
          </View>
          </ListState>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  list: { padding: spacing[5], gap: spacing[3] },
  petRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  petInfo: { flex: 1 },
  petName: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  petBreed: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 2 },
  temperament: { fontFamily: 'Inter', fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  chevron: { fontSize: 22, color: colors.textMuted },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], borderRadius: radii.xl, padding: spacing[4], borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.marigold },
  addCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: 15, color: colors.textMuted, marginTop: spacing[3] },
  emptySub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: spacing[1], textAlign: 'center', paddingHorizontal: spacing[6] },
  addPet: { fontFamily: 'Inter', fontSize: 15, color: colors.marigoldDark, fontWeight: '700', marginTop: spacing[2] },
});
