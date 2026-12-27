import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { PetAvatar, Card, Icon, ListState, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../../src/lib/api';
import { useBookingStore } from '../../../src/store/booking.store';
import { loadBookingConfig } from '../../../src/lib/website';
import { useCached } from '../../../src/lib/cached';
import { warmPackages } from '../../../src/lib/groomingSteps';
import type { Pet } from '@wag/shared-types';
import { goBack } from '../../../src/lib/nav';

export default function SelectPetScreen() {
  const { petId: preselected } = useLocalSearchParams<{ petId?: string }>();
  // Asked again on every return, so a pet added from here shows up straight away.
  const { data: pets, failed, refresh: load } = useCached('pets', () => wagApi.pets.list(), { persist: true });
  const [busy, setBusy] = useState<string | null>(null);
  const { updateGroomingDraft } = useBookingStore();

  // Which steps follow depends on the website's set-up: have it ready before a pet is tapped.
  useEffect(() => { loadBookingConfig().catch(() => {}); }, []);

  // Auto-advance if petId pre-selected
  // Once only: coming back to this screen must not jump forward again.
  const advanced = useRef(false);
  useEffect(() => {
    if (preselected && pets && !advanced.current) {
      const pet = pets.find((p) => p.id === preselected);
      if (pet) { advanced.current = true; selectPet(pet); }
    }
  }, [preselected, pets]);

  const selectPet = async (pet: Pet) => {
    if (busy) return;
    const other = useBookingStore.getState().groomingDraft.petId !== pet.id;
    updateGroomingDraft({
      // Another pet: nothing written or chosen for the last one may follow along.
      ...(other ? { notes: '', packageId: null, package: null, addOnIds: [], addOns: [], couponCode: null, discount: 0, scheduledAt: null } : {}),
      petId: pet.id, pet, assignmentMode: 'any', requestedPartnerId: null, requestedPartnerName: null, requestedPartnerDiscountPct: null, usePoints: false,
    });
    // With the website connected, prices and free times depend on the city, so the address comes first.
    setBusy(pet.id);
    let cfg;
    try {
      cfg = await loadBookingConfig();
    } catch {
      Alert.alert('Could not reach the server', 'Check your connection and try again.');
      return;
    } finally {
      setBusy(null);
    }
    if (!cfg.connected) warmPackages(pet.id);
    router.push(cfg.connected ? '/booking/grooming/select-address' : '/booking/grooming/select-package');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()}>
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Select a pet</Text>
        <View style={{ width: 50 }} />
      </View>

      <StepIndicator step={1} total={9} />

      <FlatList
        data={pets ?? []}
        contentContainerStyle={styles.list}
        keyExtractor={(p) => p.id}
        renderItem={({ item: pet }) => (
          <TouchableOpacity
            style={styles.petRow}
            onPress={() => selectPet(pet)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Select ${pet.name}`}
          >
            <PetAvatar species={pet.species} name={pet.name} imageUrl={resolveMediaUrl(pet.avatarUrl)} size={56} ringState="idle" />
            <View style={styles.petInfo}>
              <Text style={styles.petName}>{pet.name}</Text>
              <Text style={styles.petBreed}>{pet.breed} · {pet.size}</Text>
              {pet.allergies && (
                <View style={styles.allergyRow}>
                  <Icon name="alert" size={11} color={colors.warning} />
                  <Text style={styles.petAllergy} numberOfLines={1}>{pet.allergies}</Text>
                </View>
              )}
            </View>
            {busy === pet.id ? <ActivityIndicator size="small" color={colors.brandBrown} /> : <Icon name="chev" size={20} color={colors.textDisabled} />}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <ListState loading={!pets} failed={failed && !pets} onRetry={load} what="your pets">
          <View style={styles.empty}>
            <Icon name="paw" size={40} color={colors.textDisabled} />
            <Text style={styles.emptyText}>No pets added yet</Text>
            <TouchableOpacity onPress={() => router.push('/pet/add')}>
              <Text style={styles.addPet}>+ Add a pet first</Text>
            </TouchableOpacity>
          </View>
          </ListState>
        }
      />
    </SafeAreaView>
  );
}

function StepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <View style={indStyles.container}>
      {Array(total).fill(null).map((_, i) => (
        <View key={i} style={[indStyles.dot, i < step ? indStyles.active : i === step - 1 ? indStyles.current : null]} />
      ))}
    </View>
  );
}

const indStyles = StyleSheet.create({
  container: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing[5], marginBottom: spacing[4] },
  dot: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.borderLight },
  active: { backgroundColor: colors.brandBrown },
  current: { backgroundColor: colors.marigold },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  backText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  list: { paddingHorizontal: spacing[5] },
  petRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[3], borderWidth: 1, borderColor: colors.borderLight },
  petInfo: { flex: 1 },
  petName: { fontFamily: 'Inter', fontSize: typography.fontSize.base, fontWeight: '700', color: colors.textPrimary },
  petBreed: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textMuted, marginTop: 2 },
  allergyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  petAllergy: { fontFamily: 'Inter', fontSize: typography.fontSize.xs, color: colors.warning },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, marginTop: spacing[3] },
  addPet: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.marigoldDark, fontWeight: '700', marginTop: spacing[2] },
});
