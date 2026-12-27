import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { Skeleton, Icon, inr, BackArrow, Appear, Pop, Press } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../../src/lib/api';
import { useBookingStore } from '../../../src/store/booking.store';
import type { GroomingPackage, AddOn } from '@wag/shared-types';
import { goBack } from '../../../src/lib/nav';
import { useBookingConfig } from '../../../src/lib/website';
import { StepBar } from '../../../src/components/StepBar';
import { BookingFooter } from '../../../src/components/BookingFooter';
import { ADD_ONS_KEY, packagesKey, groomingSteps, groomingTotal, groomingSummary } from '../../../src/lib/groomingSteps';
import { useRemembered } from '../../../src/lib/cached';

// The server sends `inclusions`; older servers only send the raw `items` rows. Never assume either exists.
function servicesOf(pkg: GroomingPackage): string[] {
  const direct = Array.isArray(pkg.inclusions) ? pkg.inclusions : null;
  if (direct) return direct.filter((s) => typeof s === 'string' && s.trim());
  const items = (pkg as unknown as { items?: { description?: string }[] }).items;
  return Array.isArray(items) ? items.map((i) => i?.description ?? '').filter(Boolean) : [];
}

// Tags the server puts on a package; at most two are shown, most useful first.
const TAG_LABEL: Record<string, { label: string; tone: 'blue' | 'orange' | 'green' }> = {
  previously_booked: { label: 'Previously booked', tone: 'blue' },
  best_selling: { label: 'Best selling', tone: 'orange' },
  best_value: { label: 'Best value', tone: 'green' },
};

const norm = (t: string) => t.trim().toLowerCase();

/**
 * One line that makes the price ladder obvious: packages are listed cheapest first, so each one says what it adds on
 * top of the one before ("Everything in Basic, plus 3 more"), or just how many services it has.
 */
function ladderLine(prev: GroomingPackage | null, pkg: GroomingPackage): string {
  const mine = servicesOf(pkg);
  if (mine.length === 0) return '';
  if (prev) {
    const have = new Set(mine.map(norm));
    const before = servicesOf(prev);
    if (before.length > 0 && before.every((s) => have.has(norm(s)))) {
      const extra = mine.length - before.length;
      if (extra > 0) return `Everything in ${prev.name}, plus ${extra} more`;
    }
  }
  return `${mine.length} service${mine.length === 1 ? '' : 's'} included`;
}

/** Package and optional extras on one screen, with the amount so far in the bar underneath. */
export default function SelectPackageScreen() {
  const { groomingDraft, updateGroomingDraft } = useBookingStore();
  const petId = groomingDraft.petId ?? undefined;
  // Website connected: the prices of the city chosen with the address (the website charges by city).
  const city = groomingDraft.cityId ?? undefined;
  const [packages, setPackages] = useRemembered<GroomingPackage[]>(packagesKey(petId, city));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [addOns, setAddOns] = useRemembered<AddOn[]>(ADD_ONS_KEY);
  const [addOnsFailed, setAddOnsFailed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const cfg = useBookingConfig();

  useEffect(() => {
    let alive = true;
    setFailed(false);
    wagApi.bookings.getPackages(petId, city)
      .then((r) => {
        if (!alive) return;
        const list = Array.isArray(r) ? r : [];
        setPackages(list);
        // A choice kept from before takes today's price for this city, or is dropped if it is not offered here.
        const kept = useBookingStore.getState().groomingDraft.packageId;
        if (kept) {
          const fresh = list.find((p) => p.id === kept) ?? null;
          updateGroomingDraft({ packageId: fresh?.id ?? null, package: fresh });
        }
      })
      .catch(() => { if (alive) { setFailed(true); } });
    return () => { alive = false; };
  }, [attempt, petId, city, updateGroomingDraft]);

  const loadAddOns = useCallback(() => {
    setAddOnsFailed(false);
    wagApi.bookings.getAddOns()
      .then((list) => {
        setAddOns(list);
        const chosen = list.filter((a) => useBookingStore.getState().groomingDraft.addOnIds.includes(a.id));
        updateGroomingDraft({ addOnIds: chosen.map((a) => a.id), addOns: chosen });
      })
      .catch(() => setAddOnsFailed(true));
  }, [updateGroomingDraft]);
  useEffect(() => { loadAddOns(); }, [loadAddOns]);

  const toggleAddOn = (addOn: AddOn) => {
    const exists = groomingDraft.addOnIds.includes(addOn.id);
    updateGroomingDraft({
      addOnIds: exists ? groomingDraft.addOnIds.filter((id) => id !== addOn.id) : [...groomingDraft.addOnIds, addOn.id],
      addOns: exists ? groomingDraft.addOns.filter((a) => a.id !== addOn.id) : [...groomingDraft.addOns, addOn],
    });
  };

  const chosen = (packages ?? []).some((p) => p.id === groomingDraft.packageId);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Book grooming</Text>
        <View style={{ width: 50 }} />
      </View>
      <StepBar steps={groomingSteps(!!cfg?.connected)} step={2} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headingRow}>
          <Text style={styles.heading}>Choose a package</Text>
          <Text style={styles.headingNote} numberOfLines={1}>For {groomingDraft.pet?.name ?? 'your pet'}</Text>
        </View>

        {packages === null && !failed && <Skeleton kind="rows" what="the packages" />}
        {(packages ? packages.length === 0 : failed) && (
          <TouchableOpacity style={styles.state} onPress={() => { setPackages(null); setAttempt((a) => a + 1); }} accessibilityRole="button">
            <Text style={styles.stateText}>{failed ? "Couldn't load packages. Tap to try again." : 'No packages are available right now.'}</Text>
          </TouchableOpacity>
        )}
        {(packages ?? []).map((pkg, index, all) => {
          const selected = groomingDraft.packageId === pkg.id;
          const isExpanded = expanded === pkg.id;
          const services = servicesOf(pkg);
          const tags = (pkg.tags ?? []).filter((t) => TAG_LABEL[t]).slice(0, 2);
          const ladder = ladderLine(index > 0 ? all[index - 1]! : null, pkg);

          return (
            <Press
              key={pkg.id}
              style={[styles.card, selected && styles.cardSelected]}
              onPress={() => updateGroomingDraft({ packageId: pkg.id, package: pkg })}
              activeOpacity={0.9}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${pkg.name} package, ${inr(pkg.price)}`}
            >
              <View style={styles.cardRow}>
                <View style={[styles.radio, selected && styles.radioOn]}>{selected && <Pop style={styles.radioDot} />}</View>
                <View style={styles.nameCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.pkgName}>{pkg.name}</Text>
                    {tags.map((t) => (
                      <View key={t} style={[styles.tag, styles[`tag_${TAG_LABEL[t]!.tone}` as const]]}>
                        <Text style={[styles.tagText, styles[`tagText_${TAG_LABEL[t]!.tone}` as const]]}>{TAG_LABEL[t]!.label}</Text>
                      </View>
                    ))}
                  </View>
                  {!!ladder && <Text style={styles.ladder}>{ladder}</Text>}
                  {services.length > 0 && (
                    <TouchableOpacity
                      style={styles.viewBtn}
                      onPress={() => setExpanded(isExpanded ? null : pkg.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isExpanded }}
                      accessibilityLabel={`${isExpanded ? 'Hide' : 'View'} services in the ${pkg.name} package`}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={styles.viewText}>{isExpanded ? 'Hide services' : 'View services'}</Text>
                        <View style={{ transform: [{ rotate: isExpanded ? '-90deg' : '90deg' }] }}><Icon name="chev" size={12} color={colors.marigoldDark} /></View>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={styles.priceCol}>
                  <Text style={styles.price}>{inr(Number(pkg.price))}</Text>
                  {Number(pkg.mrp) > Number(pkg.price) && <Text style={styles.mrp}>{inr(Number(pkg.mrp))}</Text>}
                </View>
              </View>

              {isExpanded && services.length > 0 && (
                <Appear rise={-6} style={styles.inclusions}>
                  {services.map((item, i) => (
                    <View key={i} style={styles.inclusionRow}>
                      <Icon name="check" size={14} color={colors.success} />
                      <Text style={styles.inclusionText}>{item}</Text>
                    </View>
                  ))}
                </Appear>
              )}
            </Press>
          );
        })}

        {/* Extras */}
        {!(addOns && addOns.length === 0) && (
          <View style={styles.headingRow}>
            <Text style={styles.heading}>Add extras</Text>
            <Text style={styles.headingNote}>Optional</Text>
          </View>
        )}
        {!addOns && !addOnsFailed && <Skeleton kind="rows" count={2} what="the extras" />}
        {!addOns && addOnsFailed && (
          <TouchableOpacity onPress={loadAddOns} accessibilityRole="button">
            <Text style={styles.stateText}>Couldn't load the extras. Tap to try again.</Text>
          </TouchableOpacity>
        )}
        {(addOns ?? []).map((addOn) => {
          const on = groomingDraft.addOnIds.includes(addOn.id);
          return (
            <Press
              key={addOn.id}
              style={[styles.extra, on && styles.extraOn]}
              onPress={() => toggleAddOn(addOn)}
              activeOpacity={0.85}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <View style={[styles.box, on && styles.boxOn]}>{on && <Pop><Icon name="check" size={13} color={colors.white} /></Pop>}</View>
              <Text style={styles.extraName}>{addOn.name}</Text>
              <Text style={styles.extraPrice}>+{inr(Number(addOn.price))}</Text>
            </Press>
          );
        })}
      </ScrollView>

      <BookingFooter
        main={chosen ? inr(groomingTotal(groomingDraft)) : '—'}
        sub={chosen ? groomingSummary(groomingDraft) : 'Choose a package'}
        label="Continue"
        disabled={!chosen}
        onPress={() => router.push('/booking/grooming/select-date-time')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[3] },
  backText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[4], paddingBottom: spacing[6], gap: spacing[3] },
  headingRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing[3], marginTop: spacing[1] },
  heading: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  headingNote: { flexShrink: 1, fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  state: { alignItems: 'center', paddingVertical: spacing[10] },
  stateText: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, textAlign: 'center' },
  card: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.borderLight, padding: spacing[3] + 2 },
  cardSelected: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  nameCol: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[2] },
  pkgName: { flexShrink: 1, fontFamily: 'Inter', fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
  tag: { borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 2 },
  tag_blue: { backgroundColor: colors.infoLight },
  tag_orange: { backgroundColor: colors.marigoldBg },
  tag_green: { backgroundColor: colors.successLight },
  tagText: { fontFamily: 'Inter', fontSize: 10.5, fontWeight: '800' },
  tagText_blue: { color: colors.info },
  tagText_orange: { color: colors.marigoldDark },
  tagText_green: { color: colors.success },
  ladder: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  viewBtn: { alignSelf: 'flex-start', marginTop: 4 },
  viewText: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '800', color: colors.marigoldDark },
  priceCol: { flexShrink: 0, alignItems: 'flex-end' },
  price: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.brandBrown },
  mrp: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, textDecorationLine: 'line-through' },
  inclusions: { borderTopWidth: 1, borderTopColor: colors.borderLight, paddingTop: spacing[3], marginTop: spacing[3] },
  inclusionRow: { flexDirection: 'row', gap: spacing[2], marginBottom: spacing[2] },
  check: { color: colors.success, fontWeight: '700', fontSize: typography.fontSize.sm },
  inclusionText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, color: colors.textSecondary, flex: 1 },
  extra: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.lg, paddingHorizontal: spacing[3], paddingVertical: spacing[3] + 2, backgroundColor: colors.white },
  extraOn: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  extraName: { flex: 1, fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  extraPrice: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
});
