import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from '../../../src/components/Screen';
import { inr, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { format } from 'date-fns';
import { useBookingStore } from '../../../src/store/booking.store';
import { SlotPicker } from '../../../src/components/SlotPicker';
import { WebsiteSlotPicker } from '../../../src/components/WebsiteSlotPicker';
import { useBookingConfig } from '../../../src/lib/website';
import { goBack } from '../../../src/lib/nav';
import { StepBar } from '../../../src/components/StepBar';
import { BookingFooter } from '../../../src/components/BookingFooter';
import { groomingSteps, groomingTotal } from '../../../src/lib/groomingSteps';

// Today is bookable: only slots that start at least 30 minutes from now are offered (rule shared with the API).
export default function SelectDateTimeScreen() {
  const { groomingDraft, updateGroomingDraft } = useBookingStore();
  const [when, setWhen] = useState<Date | null>(null);
  const cfg = useBookingConfig();
  const website = !!cfg?.connected && !!groomingDraft.packageId && !!groomingDraft.addressId;

  const handleContinue = () => {
    if (!when) return;
    updateGroomingDraft({ scheduledAt: when.toISOString() });
    router.push(website ? '/booking/grooming/groomer-note' : '/booking/grooming/select-address');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Pick a Date & Time</Text>
        <View style={{ width: 50 }} />
      </View>
      <StepBar steps={groomingSteps(!!cfg?.connected)} step={3} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {cfg === null ? null : website ? (
          <WebsiteSlotPicker
            packageId={groomingDraft.packageId!}
            addressId={groomingDraft.addressId!}
            cityId={groomingDraft.cityId}
            daysAhead={cfg.maxDaysAhead ?? 10}
            sameDay={!!groomingDraft.cityId && !!cfg.sameDayCities?.includes(groomingDraft.cityId)}
            onChange={setWhen}
          />
        ) : (
          <SlotPicker onChange={setWhen} />
        )}
      </ScrollView>

      <BookingFooter
        main={inr(groomingTotal(groomingDraft))}
        sub={when ? format(when, 'EEE, d MMM · h:mm a') : 'Pick a time'}
        label="Continue"
        disabled={!when}
        onPress={handleContinue}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[4], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: typography.fontSize.lg, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[4] },
});
