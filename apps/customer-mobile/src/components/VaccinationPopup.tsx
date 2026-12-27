import React, { useEffect, useRef, useState } from 'react';
import { AppState, View, Text, StyleSheet, Modal, Animated, Easing, TouchableOpacity, Pressable } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { format } from 'date-fns';
import type { Pet } from '@wag/shared-types';
import { Icon, PetAvatar } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { resolveMediaUrl } from '../lib/api';
import { reduceMotion } from '../hooks/useReduceMotion';

// Once per app launch: the pop-up is a reminder on opening the app, not on every visit to the home tab.
let shownThisLaunch = false;
const launchedAt = Date.now();
/** Room for the opening screen, plus a moment to look at the page, before anything opens over it. */
const AFTER_LAUNCH_MS = 4500;
const AFTER_PETS_MS = 1200;

const isPending = (p: Pet) => p.vaccination?.state === 'overdue' || p.vaccination?.state === 'due_soon';

/**
 * Shown when the app opens and any pet has a vaccination overdue or due soon. Fades and grows in, the syringe badge
 * pulses, and each pet links to its vaccination records. Only opens while the home tab is in view.
 */
export const VaccinationPopup = React.memo(function VaccinationPopup({ pets }: { pets: Pet[] }) {
  // The pets it opened with: a refresh behind it must not change its size.
  const [pending, setPending] = useState<Pet[] | null>(null);
  const focused = useIsFocused();
  const latest = useRef(pets);
  latest.current = pets;
  const show = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const closing = useRef(false);
  const due = pets.some(isPending);

  useEffect(() => {
    if (shownThisLaunch || !due || !focused) return;
    let t: ReturnType<typeof setTimeout>;
    const tryOpen = () => {
      const list = latest.current.filter(isPending);
      if (shownThisLaunch || list.length === 0) return;
      // Behind a system question (permissions) or in the background: wait for the customer to be back.
      if (AppState.currentState !== 'active') { t = setTimeout(tryOpen, 1000); return; }
      shownThisLaunch = true;
      setPending(list);
    };
    t = setTimeout(tryOpen, Math.max(AFTER_PETS_MS, launchedAt + AFTER_LAUNCH_MS - Date.now()));
    return () => clearTimeout(t);
  }, [due, focused]);

  useEffect(() => {
    if (!pending) return;
    closing.current = false;
    if (reduceMotion()) { show.setValue(1); return; }
    show.setValue(0);
    Animated.timing(show, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.12, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pending, show, pulse]);

  if (!pending) return null;

  // Leaves the way it came, and only then opens the next page, so the two do not move at once.
  const close = (then?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    const done = () => { setPending(null); then?.(); };
    if (reduceMotion()) { done(); return; }
    Animated.timing(show, { toValue: 0, duration: 160, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(done);
  };
  const openPet = (p: Pet) => close(() => router.push({ pathname: '/pet/vaccines', params: { id: p.id } }));
  const anyOverdue = pending.some((p) => p.vaccination?.state === 'overdue');

  return (
    <Modal transparent visible animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <View style={styles.page}>
        <Animated.View style={[styles.backdrop, { opacity: show }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          needsOffscreenAlphaCompositing
          style={[styles.card, { opacity: show, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
          accessibilityViewIsModal
        >
          <Animated.View style={[styles.badge, anyOverdue ? styles.badgeWarn : styles.badgeSoon, { transform: [{ scale: pulse }] }]}>
            <Icon name="syringe" size={26} color={colors.white} />
          </Animated.View>
          <Text style={styles.title}>{anyOverdue ? 'Vaccination overdue' : 'Vaccination due soon'}</Text>
          <Text style={styles.sub}>
            {pending.length === 1 ? `${pending[0]!.name} needs a vaccination.` : `${pending.length} of your pets need a vaccination.`} Book a vet visit, then update the record.
          </Text>

          <View style={styles.list}>
            {pending.slice(0, 4).map((p) => {
              const v = p.vaccination!;
              const overdue = v.state === 'overdue';
              return (
                <TouchableOpacity key={p.id} style={styles.row} onPress={() => openPet(p)} accessibilityRole="button" accessibilityLabel={`${p.name}: ${v.label}. Open vaccination records`}>
                  <PetAvatar species={p.species} name={p.name} imageUrl={resolveMediaUrl(p.avatarUrl)} size={38} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.petName} numberOfLines={1}>{p.name}</Text>
                    <Text style={[styles.petSub, overdue && styles.petSubWarn]} numberOfLines={1}>
                      {v.nextDueVaccine ?? 'Vaccine'} · {overdue ? 'was due' : 'due'} {v.nextDueDate ? format(new Date(v.nextDueDate), 'd MMM') : ''}
                    </Text>
                  </View>
                  <Icon name="chev" size={15} color={colors.textDisabled} />
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity style={styles.primary} onPress={() => openPet(pending[0]!)} accessibilityRole="button">
            <Text style={styles.primaryText}>Update records</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} onPress={() => close()} accessibilityRole="button">
            <Text style={styles.secondaryText}>Remind me later</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(28,16,6,0.55)' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[6] },
  card: { width: '100%', maxWidth: 360, backgroundColor: colors.white, borderRadius: radii['2xl'], paddingHorizontal: spacing[5], paddingBottom: spacing[4], paddingTop: spacing[8], alignItems: 'center' },
  badge: { position: 'absolute', top: -30, width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.white },
  badgeWarn: { backgroundColor: colors.error },
  badgeSoon: { backgroundColor: colors.marigold },
  title: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
  sub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing[2], lineHeight: 19 },
  list: { alignSelf: 'stretch', marginTop: spacing[4], gap: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.canvas, borderRadius: radii.lg, padding: spacing[3] },
  petName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  petSub: { fontFamily: 'Inter', fontSize: 12, color: colors.marigoldDark, marginTop: 1 },
  petSubWarn: { color: colors.error },
  primary: { alignSelf: 'stretch', height: 48, borderRadius: radii.lg, backgroundColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center', marginTop: spacing[4] },
  primaryText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.white },
  secondary: { alignSelf: 'stretch', height: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing[1] },
  secondaryText: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textMuted },
});
