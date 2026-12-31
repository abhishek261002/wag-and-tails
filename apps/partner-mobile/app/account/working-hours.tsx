import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Switch } from 'react-native';
import { SafeAreaView } from '@wag/ui-mobile';
import { useCached, putCached, ListState, Button, BottomSheet, Icon, showToast } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { goBack } from '../../src/lib/nav';
import { WheelPicker } from '../../src/components/WheelPicker';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const DAY_NAMES: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

// Hours can be set from 6:00 am to 8:00 pm (dog walks start at 6 am and end by 8 pm), in 5-minute steps. Everyone starts at
// 9:00 am – 7:00 pm on all seven days (walkers at 6:00 am – 8:00 pm), which is also what the server assumes for a partner who never saved hours.
const FIRST_HOUR = 6;
const LAST_HOUR = 20;
const MIN_MIN = FIRST_HOUR * 60;
const MAX_MIN = LAST_HOUR * 60;
const STEP = 5;
const DEFAULT_START = '09:00';
const DEFAULT_END = '19:00';

type DaySlot = { active: boolean; start: string; end: string };
type Schedule = Record<string, DaySlot>;

const toMinutes = (v: string) => { const [h, m] = v.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
const fromMinutes = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
// Anything saved outside the allowed range or off the 5-minute grid is brought to the nearest allowed time.
const snap = (v: string) => fromMinutes(Math.max(MIN_MIN, Math.min(MAX_MIN, Math.round(toMinutes(v) / STEP) * STEP)));
const fmt = (v: string) => {
  const t = toMinutes(v); const h = Math.floor(t / 60); const m = t % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const lengthText = (mins: number) => {
  const h = Math.floor(mins / 60); const m = mins % 60;
  return `${h ? `${h} hour${h === 1 ? '' : 's'}` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}`;
};

const HOUR_ITEMS = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => { const h = FIRST_HOUR + i; return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`; });
const MINUTE_ITEMS = Array.from({ length: 60 / STEP }, (_, i) => String(i * STEP).padStart(2, '0'));

const defaultSchedule = (walker = false): Schedule =>
  Object.fromEntries(DAYS.map((d) => [d, { active: true, start: walker ? '06:00' : DEFAULT_START, end: walker ? '20:00' : DEFAULT_END }]));

const USUAL = defaultSchedule();

export default function WorkingHoursScreen() {
  // The saved hours. While they are not known the page shows no hours: saving the usual ones over them would lose them.
  const { data: savedHours, failed, refresh } = useCached<Schedule>('hours', async () => {
    const p: any = await wagApi.partner.getProfile();
    if (!p?.availability?.length) return defaultSchedule(!!p?.modes?.includes('walking'));
    const next: Schedule = Object.fromEntries(DAYS.map((d) => [d, { active: false, start: DEFAULT_START, end: DEFAULT_END }]));
    for (const slot of p.availability) next[slot.day] = { active: true, start: slot.startTime, end: slot.endTime };
    return next;
  });
  const [edited, setEdited] = useState<Schedule | null>(null);
  const loaded = !!(edited ?? savedHours);
  const schedule = edited ?? savedHours ?? USUAL;
  const setSchedule = (change: (s: Schedule) => Schedule) => setEdited((e) => change(e ?? savedHours ?? USUAL));
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const toggle = (day: string, on: boolean) => setSchedule((s) => ({ ...s, [day]: { ...s[day]!, active: on } }));

  const save = async () => {
    setSaving(true);
    try {
      const availability = DAYS.filter((d) => schedule[d]?.active).map((d) => ({
        day: d, startTime: schedule[d]!.start, endTime: schedule[d]!.end,
      }));
      await wagApi.partner.upsertAvailability(availability);
      putCached('hours', schedule);
      showToast('Working hours saved');
      goBack('/(tabs)/account');
    } catch (err: any) {
      Alert.alert('Could not save', err?.response?.data?.message ?? err?.message ?? 'Please try again.');
    } finally { setSaving(false); }
  };

  const apply = (day: string, start: string, end: string, everyDay: boolean) => {
    setSchedule((s) => {
      const next = { ...s, [day]: { active: true, start, end } };
      if (everyDay) for (const d of DAYS) if (next[d]!.active) next[d] = { active: true, start, end };
      return next;
    });
    setEditing(null);
  };

  const workingDays = DAYS.filter((d) => schedule[d]!.active).length;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} style={styles.backBtn} accessibilityLabel="Go back">
          <Icon name="back" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Working hours</Text>
      </View>

      {!loaded ? (
        <ListState loading failed={failed} onRetry={refresh} what="your working hours"><View /></ListState>
      ) : (
        <>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.intro}>Set the days and hours you take jobs. Tap a day to change its hours.</Text>
          <View style={styles.card}>
            {DAYS.map((day, i) => {
              const slot = schedule[day]!;
              return (
                <TouchableOpacity
                  key={day}
                  activeOpacity={0.7}
                  style={[styles.dayRow, i > 0 && styles.dayRowBorder]}
                  onPress={() => { if (!slot.active) toggle(day, true); setEditing(day); }}
                  accessibilityRole="button"
                  accessibilityLabel={`${DAY_NAMES[day]}, ${slot.active ? `${fmt(slot.start)} to ${fmt(slot.end)}` : 'not available'}. Change hours`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.dayName, !slot.active && styles.dayNameOff]}>{DAY_NAMES[day]}</Text>
                    {slot.active ? (
                      <View style={styles.hoursRow}>
                        <Icon name="clock" size={14} color={colors.marigoldDark} />
                        <Text style={styles.hoursText}>{fmt(slot.start)} – {fmt(slot.end)}</Text>
                        <Icon name="chev" size={13} color={colors.marigoldDark} />
                      </View>
                    ) : (
                      <Text style={styles.offText}>Not available</Text>
                    )}
                  </View>
                  <Switch
                    value={slot.active}
                    onValueChange={(on) => toggle(day, on)}
                    trackColor={{ false: '#D9CFC4', true: colors.success }}
                    thumbColor={colors.white}
                    accessibilityLabel={`${DAY_NAMES[day]} available`}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.note}>
            <Icon name="info" size={18} color={colors.marigoldDark} />
            <Text style={styles.noteText}>You get job alerts only for jobs that fall inside these hours. Other jobs still show in Open jobs if you want to take one, and jobs you already took are not affected.</Text>
          </View>
        </ScrollView>
        <View style={styles.dock}>
          <Button onPress={save} loading={saving} fullWidth disabled={workingDays === 0}>
            {workingDays === 0 ? 'Pick at least one day' : 'Save hours'}
          </Button>
        </View>
        </>
      )}

      {editing && (
        <TimeSheet
          key={editing}
          dayName={DAY_NAMES[editing]!}
          initialStart={snap(schedule[editing]!.start)}
          initialEnd={snap(schedule[editing]!.end)}
          otherDays={DAYS.filter((d) => d !== editing && schedule[d]!.active).length}
          onCancel={() => setEditing(null)}
          onDone={(s, e, every) => apply(editing, s, e, every)}
        />
      )}
    </SafeAreaView>
  );
}

function TimeSheet({ dayName, initialStart, initialEnd, otherDays, onCancel, onDone }: {
  dayName: string; initialStart: string; initialEnd: string; otherDays: number;
  onCancel: () => void; onDone: (start: string, end: string, everyDay: boolean) => void;
}) {
  const [start, setStart] = useState(toMinutes(initialStart));
  const [end, setEnd] = useState(toMinutes(initialEnd));
  const [everyDay, setEveryDay] = useState(false);
  // One pair of wheels at a time: it sets whichever of Start / Finish is selected at the top.
  const [active, setActive] = useState<'start' | 'end'>('start');

  const length = end - start;
  const valid = length > 0;

  return (
    <BottomSheet visible onDismiss={onCancel} snapPoints="auto">
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>{dayName} hours</Text>
        <Text style={styles.sheetSub}>Scroll the wheels to set the time.</Text>

        <View style={styles.tabs}>
          <TimeTab label="Start" value={start} active={active === 'start'} onPress={() => setActive('start')} />
          <TimeTab label="Finish" value={end} active={active === 'end'} onPress={() => setActive('end')} />
        </View>

        <View style={styles.glass}>
          <TimeWheels
            label={active === 'start' ? 'Start' : 'Finish'}
            value={active === 'start' ? start : end}
            onChange={active === 'start' ? setStart : setEnd}
          />
        </View>
        <Text style={styles.tabHint}>{active === 'start' ? 'Now tap Finish to set the end time.' : 'Tap Start to change when you begin.'}</Text>

        {otherDays > 0 && (
          <TouchableOpacity style={styles.everyRow} onPress={() => setEveryDay((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: everyDay }}>
            <View style={[styles.box, everyDay && styles.boxOn]}>{everyDay && <Icon name="check" size={13} color={colors.white} />}</View>
            <Text style={styles.everyText}>Use these hours for every working day</Text>
          </TouchableOpacity>
        )}

        {!valid && <Text style={styles.error}>Finish time must be after the start time.</Text>}
        <Button
          fullWidth
          disabled={!valid}
          onPress={() => onDone(fromMinutes(start), fromMinutes(end), everyDay)}
          style={{ marginTop: spacing[4] }}
        >
          {valid ? `Done · ${lengthText(length)}` : 'Check the times'}
        </Button>
      </View>
    </BottomSheet>
  );
}

// The Start / Finish choice at the top of the sheet: the selected one is outlined, the other is quiet.
function TimeTab({ label, value, active, onPress }: { label: string; value: number; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.tab, active && styles.tabOn]} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: active }}>
      <Text style={[styles.tabLabel, active && styles.tabLabelOn]}>{label}</Text>
      <Text style={[styles.tabValue, !active && styles.tabValueOff]}>{fmt(fromMinutes(value))}</Text>
    </TouchableOpacity>
  );
}

// An hour drum and a minute drum side by side, like an alarm clock.
function TimeWheels({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  // 8:00 pm is the last time allowed, so nothing after "8 pm" can be picked.
  const minutes = useMemo(() => (hour >= LAST_HOUR ? [MINUTE_ITEMS[0]!] : MINUTE_ITEMS), [hour]);
  const minuteIndex = Math.min(minutes.length - 1, Math.round(minute / STEP));

  return (
    <View style={styles.wheelPair}>
      <WheelPicker
        label={`${label} hour`}
        items={HOUR_ITEMS}
        selectedIndex={hour - FIRST_HOUR}
        width={130}
        onChange={(i) => { const h = FIRST_HOUR + i; onChange(h * 60 + (h >= LAST_HOUR ? 0 : minute)); }}
      />
      <Text style={styles.colon}>:</Text>
      <WheelPicker
        label={`${label} minutes`}
        items={minutes}
        selectedIndex={minuteIndex}
        width={92}
        onChange={(i) => onChange(hour * 60 + i * STEP)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingTop: spacing[3], paddingBottom: spacing[3] },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[4], paddingBottom: 120 },
  intro: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginHorizontal: 4, marginBottom: spacing[3] },
  card: { backgroundColor: colors.white, borderRadius: 18, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden' },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: 12 },
  dayRowBorder: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  dayName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  dayNameOff: { color: colors.textMuted },
  hoursRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  hoursText: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.marigoldDark },
  offText: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 3 },
  note: { flexDirection: 'row', gap: 10, backgroundColor: colors.warningLight, borderRadius: 14, padding: 12, marginTop: spacing[4] },
  noteText: { flex: 1, fontFamily: 'Inter', fontSize: 12.5, lineHeight: 18, color: colors.textSecondary },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing[4], paddingTop: spacing[3], paddingBottom: spacing[6], backgroundColor: colors.canvas },

  sheet: { paddingHorizontal: spacing[5], paddingBottom: spacing[2] },
  sheetTitle: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.textPrimary },
  sheetSub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 4 },
  // Start / Finish at the top, clearly apart: the chosen one is outlined and tinted, the other stays quiet.
  tabs: { flexDirection: 'row', gap: 14, marginTop: spacing[4] },
  tab: { flex: 1, borderRadius: 16, borderWidth: 2, borderColor: colors.borderLight, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: colors.white },
  tabOn: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLight },
  tabLabel: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textMuted },
  tabLabelOn: { color: colors.brandBrown },
  tabValue: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginTop: 2 },
  tabValueOff: { color: colors.textSecondary },
  tabHint: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing[2] },
  // The wheels sit on one plain, soft panel (no shapes behind them), so the numbers are the only thing to look at.
  glass: { marginTop: spacing[3], borderRadius: 28, backgroundColor: '#F6EEE5', overflow: 'hidden', paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: colors.borderLight },
  wheelPair: { flexDirection: 'row', alignItems: 'center' },
  colon: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.textPrimary, marginHorizontal: 4, marginTop: -4 },
  everyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: spacing[4] },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: colors.biscuit, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.brandBrown, borderColor: colors.brandBrown },
  everyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textSecondary },
  error: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.error, marginTop: spacing[3], textAlign: 'center' },
});
