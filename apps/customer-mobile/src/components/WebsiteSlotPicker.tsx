import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { format, addDays } from 'date-fns';
import { Bone, Bones, Loaded } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { peekCached, putCached } from '../lib/cached';
import { TextBone } from './TextBone';

interface Where {
  packageId: string;
  addressId: string;
  cityId?: string | null;
  /** Moving an existing booking: its own slot does not count as taken. */
  bookingId?: string;
}
interface Props extends Where {
  daysAhead?: number;
  /** Whether this city takes bookings for today. If not, today shows as full and tomorrow is opened first. */
  sameDay?: boolean;
  onChange: (at: Date | null) => void;
}

const dayKeyOf = (d: Date) => format(d, 'yyyy-MM-dd');
const slotsKey = (w: Where, d: string) => `dayslots:${w.packageId}:${w.addressId}:${w.cityId ?? ''}:${w.bookingId ?? ''}:${d}`;
interface Slot { at: string; free: boolean }
interface DaySlots { at: number; list: Slot[] }
const same = (a: Slot[], b: Slot[]) => a.length === b.length && a.every((s, i) => s.at === b[i]!.at && s.free === b[i]!.free);

/** Times asked for a moment ago may be shown; anything older waits for the calendar. The picker asks again either way. */
const FRESH_MS = 60_000;
/** Asked for this recently: no need to ask again just because the day was opened. */
const JUST_NOW_MS = 10_000;
const remembered = (w: Where, d: string) => {
  const c = peekCached<DaySlots>(slotsKey(w, d));
  return c && Date.now() - c.at < FRESH_MS ? c : null;
};
async function fetchDay(w: Where, d: string): Promise<DaySlots> {
  const list = await wagApi.bookings.getDaySlots(w.packageId, d, w.addressId, { ...(w.cityId ? { cityId: w.cityId } : {}), ...(w.bookingId ? { bookingId: w.bookingId } : {}) });
  const day = { at: Date.now(), list };
  putCached(slotsKey(w, d), day);
  return day;
}
/**
 * Slots from the website's calendar (city capacity, buffer, holidays), so the website and the app never double-book.
 * Each day's free times are fetched when the day is opened; a day with none left shows "Full".
 */
export function WebsiteSlotPicker({ packageId, addressId, cityId, bookingId, daysAhead = 10, sameDay = false, onChange }: Props) {
  const where: Where = { packageId, addressId, cityId, bookingId };
  const days = useMemo(() => Array.from({ length: Math.max(2, daysAhead) }, (_, i) => addDays(new Date(), i)), [daysAhead]);
  const [day, setDay] = useState(() => dayKeyOf(days[sameDay ? 0 : 1]!));
  const [byDay, setByDay] = useState<Record<string, Slot[] | 'error'>>(() => {
    const first = remembered(where, day);
    return first ? { [day]: first.list } : {};
  });
  const [picked, setPicked] = useState<string | null>(null);
  // When each day was last answered, and which request for it is the newest.
  const answered = useRef<Record<string, number>>({ [day]: remembered(where, day)?.at ?? 0 });
  const turn = useRef<Record<string, number>>({});
  // The grid keeps its height while another day loads, or has fewer times.
  const [gridHeight, setGridHeight] = useState(0);

  const load = (d: string) => {
    const mine = (turn.current[d] = (turn.current[d] ?? 0) + 1);
    fetchDay(where, d)
      .then(({ at, list }) => {
        if (mine !== turn.current[d]) return;
        answered.current[d] = at;
        setByDay((m) => (Array.isArray(m[d]) && same(m[d] as Slot[], list) ? m : { ...m, [d]: list }));
      })
      .catch(() => {
        if (mine !== turn.current[d]) return;
        // One missed refresh does not wipe the times on screen; times nobody could confirm for two minutes do go.
        setByDay((m) => (Array.isArray(m[d]) && Date.now() - (answered.current[d] ?? 0) < 120_000 ? m : { ...m, [d]: 'error' }));
      });
  };
  const retry = () => { setByDay(({ [day]: _gone, ...rest }) => rest); load(day); };

  // A day opened again shows what it had and is checked again straight away.
  useEffect(() => { if (Date.now() - (answered.current[day] ?? 0) > JUST_NOW_MS) load(day); }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  // Refresh the open day every minute: someone on the website may take a slot meanwhile.
  useEffect(() => {
    const t = setInterval(() => load(day), 60_000);
    return () => clearInterval(t);
  }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const list = byDay[day];
    if (picked && Array.isArray(list) && !list.some((s) => s.at === picked && s.free)) { setPicked(null); }
  }, [byDay, day, picked]);
  useEffect(() => { onChange(picked ? new Date(picked) : null); }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const slots = byDay[day];
  const isToday = day === dayKeyOf(days[0]!);
  const full = (key: string, i: number) => (i === 0 && !sameDay) || (Array.isArray(byDay[key]) && !(byDay[key] as Slot[]).some((s) => s.free));
  return (
    <View>
      <Text style={styles.sectionLabel}>DATE</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: spacing[5] }}>
        {days.map((d, i) => {
          const key = dayKeyOf(d);
          const active = key === day;
          const isFull = full(key, i);
          return (
            <TouchableOpacity
              key={key}
              style={[styles.dayChip, active && styles.dayChipActive, isFull && !active && styles.dayChipDisabled]}
              onPress={() => { setDay(key); setPicked(null); }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.dayWeekday, active && styles.dayTextActive]}>{i === 0 ? 'Today' : format(d, 'EEE')}</Text>
              <Text style={[styles.dayDate, active && styles.dayTextActive]}>{format(d, 'd')}</Text>
              <Text style={[styles.dayMonth, active && styles.dayTextActive]}>{isFull ? 'Full' : format(d, 'MMM')}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={[styles.sectionLabel, { marginTop: spacing[5] }]}>TIME SLOT</Text>
      <View style={{ minHeight: gridHeight }}>
        <Loaded ready={slots !== undefined} placeholder={<GridBones />}>
          {slots === 'error' ? (
            <TouchableOpacity onPress={retry}><Text style={styles.notice}>Could not load times. Tap to try again.</Text></TouchableOpacity>
          ) : (
            <>
            {!slots?.some((s) => s.free) && (
              <Text style={styles.notice}>{isToday && !sameDay ? 'All slots for today are booked. Please pick tomorrow or a later day.' : 'All slots on this day are booked. Please pick another day.'}</Text>
            )}
            <View style={styles.slotsGrid} onLayout={(e) => { const h = e.nativeEvent.layout.height; setGridHeight((cur) => Math.max(cur, h)); }}>
              {(slots ?? []).map(({ at: iso, free }) => {
                const active = picked === iso;
                return (
                  <TouchableOpacity key={iso} style={[styles.slot, active && styles.slotActive, !free && styles.slotTaken]} onPress={() => setPicked(iso)} disabled={!free} accessibilityRole="radio" accessibilityState={{ selected: active, disabled: !free }} accessibilityLabel={`${format(new Date(iso), 'h:mm a')}${free ? '' : ', booked'}`}>
                    <Text style={[styles.slotText, active && styles.slotTextActive, !free && styles.slotTextTaken]}>{format(new Date(iso), 'h:mm a')}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            </>
          )}
        </Loaded>
      </View>
    </View>
  );
}

function GridBones() {
  return (
    <Bones what="times" style={styles.slotsGrid}>
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} style={[styles.slot, styles.slotBone]}><TextBone style={styles.slotText} w={58} /></View>
      ))}
    </Bones>
  );
}

/** Stands in for the whole picker while it is not yet known which calendar to ask. */
export function SlotPickerBones() {
  return (
    <View>
      <Bones what="dates">
        <Text style={styles.sectionLabel}> </Text>
        <View style={styles.dayBones}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={styles.dayChip}>
              <TextBone style={styles.dayWeekday} w={28} />
              <Bone w={24} h={20} style={{ marginVertical: 5 }} />
              <TextBone style={styles.dayMonth} w={26} />
            </View>
          ))}
        </View>
        <Text style={[styles.sectionLabel, { marginTop: spacing[5] }]}> </Text>
      </Bones>
      <GridBones />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionLabel: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing[3] },
  dayChip: { alignItems: 'center', paddingVertical: spacing[3], paddingHorizontal: spacing[4], borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.borderLight, marginRight: spacing[2], backgroundColor: colors.white, minWidth: 60 },
  dayChipActive: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  dayChipDisabled: { opacity: 0.4 },
  dayWeekday: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, fontWeight: '600' },
  dayDate: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary, marginVertical: 2 },
  dayMonth: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  dayTextActive: { color: colors.white },
  slotsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  slot: { paddingHorizontal: spacing[4], paddingVertical: spacing[3], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  slotActive: { backgroundColor: colors.marigold, borderColor: colors.marigold },
  slotText: { fontFamily: 'Inter', fontSize: typography.fontSize.sm, fontWeight: '600', color: colors.textSecondary },
  slotTextActive: { color: colors.white },
  slotTaken: { backgroundColor: colors.surfaceAlt, borderColor: colors.surfaceAlt },
  slotTextTaken: { color: colors.textDisabled, textDecorationLine: 'line-through' },
  slotBone: { backgroundColor: colors.canvas },
  dayBones: { flexDirection: 'row', overflow: 'hidden' },
  notice: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginBottom: spacing[3] },
});
