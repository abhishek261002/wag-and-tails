import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { inr, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { WALKING_SLOT_HOURS, WALK_HOURS_TEXT, walkNowOpen } from '@wag/shared-types';
import { useBookingStore } from '../../../src/store/booking.store';
import { SlotPicker } from '../../../src/components/SlotPicker';
import { OptionRow } from '../../../src/components/OptionRow';
import { BookingFooter } from '../../../src/components/BookingFooter';
import { useWalkPrice } from '../../../src/lib/walkPrice';
import { goBack } from '../../../src/lib/nav';

/** Walk now, or pick a day and time. Address, walker and payment come on the checkout that follows. */
export default function WalkWhenScreen() {
  const { walkDraft, updateWalkDraft } = useBookingStore();
  const { price } = useWalkPrice(walkDraft.durationMinutes);
  // Offered only while walks run. Checked again every half minute, for a page left open past closing time.
  const [nowOpen, setNowOpen] = useState(() => walkNowOpen());
  const [wantsNow, setScheduleNow] = useState(true);
  const scheduleNow = wantsNow && nowOpen;
  useEffect(() => {
    const t = setInterval(() => setNowOpen(walkNowOpen()), 30_000);
    return () => clearInterval(t);
  }, []);
  const [when, setWhen] = useState<Date | null>(null);
  const ready = scheduleNow || !!when;

  const handleContinue = () => {
    if (!ready) return;
    updateWalkDraft({ scheduleNow, scheduledAt: scheduleNow ? null : when!.toISOString() });
    router.push('/booking/walking/checkout' as any);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>When to walk?</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {nowOpen && <OptionRow icon="spark" title="Walk now" detail="As soon as a walker accepts" selected={scheduleNow} onPress={() => { setScheduleNow(true); setWhen(null); }} />}
        <OptionRow icon="cal" title="Schedule for later" detail={nowOpen ? 'Pick a date and time' : `Walks run ${WALK_HOURS_TEXT}`} selected={!scheduleNow} onPress={() => setScheduleNow(false)} />
        {!scheduleNow && (
          <View style={styles.picker}>
            <SlotPicker hours={WALKING_SLOT_HOURS} onChange={setWhen} dateLabel="DATE" timeLabel="TIME" />
          </View>
        )}
      </ScrollView>

      <BookingFooter
        main={price === null ? '—' : inr(price)}
        sub={`${walkDraft.durationMinutes} min · ${scheduleNow ? 'walk now' : when ? 'scheduled' : 'pick a time'}`}
        label="Continue"
        disabled={!ready}
        onPress={handleContinue}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[4] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[4], paddingBottom: spacing[6], gap: spacing[3] },
  picker: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[4] },
});
