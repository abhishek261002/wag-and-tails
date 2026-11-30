import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Alert, KeyboardAvoidingView, Image } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, type IconName } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi, resolveMediaUrl } from '../../../src/lib/api';
import { format } from 'date-fns';
import { goHome } from '../../../src/lib/nav';

export default function WalkSummaryScreen() {
  const { id: bookingId } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<any>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (bookingId) wagApi.bookings.get(bookingId).then(setBooking).catch(() => {});
  }, [bookingId]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await wagApi.bookings.addReview(bookingId!, { rating, comment });
      Alert.alert('Thank you!', 'Your review has been submitted.', [
        { text: 'OK', onPress: () => goHome() },
      ]);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not submit review');
    } finally {
      setSubmitting(false);
    }
  };

  const partnerName = booking?.partner?.user?.profile
    ? `${booking.partner.user.profile.firstName} ${booking.partner.user.profile.lastName}`
    : 'Your Walker';
  const photos: string[] = booking?.afterPhotos ?? [];

  return (
    <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.completedBadge}>
            <Icon name="check" size={44} color={colors.success} />
          </View>
          <Text style={styles.headline}>Walk Complete!</Text>
          <Text style={styles.sub}>
            {booking?.petName ?? 'Your dog'} had a great walk with {partnerName}
          </Text>
        </View>

        {/* Stats */}
        {booking && (
          <View style={styles.statsRow}>
            <StatBox icon="clock" label="Duration" value={`${booking.durationMinutes} min`} />
            <StatBox icon="card" label="Total" value={`₹${booking.total}`} />
          </View>
        )}

        {/* Photos the walker took */}
        {photos.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Icon name="cam" size={15} color={colors.textPrimary} />
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Walk Photos</Text>
            </View>
            <View style={styles.photoRow}>
              {photos.map((url) => (
                <Image key={url} source={{ uri: resolveMediaUrl(url) ?? undefined }} style={styles.photo} accessibilityLabel="Photo from the walk" />
              ))}
            </View>
          </View>
        )}

        {/* Rating */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Rate {partnerName}</Text>
          <View style={styles.starsRow}>
            {[1,2,3,4,5].map((s) => (
              <TouchableOpacity key={s} onPress={() => setRating(s)} accessibilityLabel={`Rate ${s} stars`}>
                <Text style={[styles.star, s <= rating && styles.starActive]}>★</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.reviewInput}
            value={comment}
            onChangeText={setComment}
            placeholder="Write a review (optional)"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            accessibilityLabel="Write a review"
          />
        </View>

        <Button onPress={handleSubmit} fullWidth loading={submitting} disabled={rating === 0} style={styles.submitBtn}>
          {rating === 0 ? 'Tap a star to rate' : 'Submit review'}
        </Button>

        <TouchableOpacity style={styles.skipBtn} onPress={() => goHome()}>
          <Text style={styles.skipText}>Skip for now</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  );
}

function StatBox({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Icon name={icon} size={22} color={colors.brandBrown} />
      <Text style={[styles.statValue, { marginTop: spacing[1] }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  header: { alignItems: 'center', paddingVertical: spacing[8] },
  completedBadge: { width: 100, height: 100, borderRadius: 50, backgroundColor: colors.successLight, alignItems: 'center', justifyContent: 'center', marginBottom: spacing[4] },
  headline: { fontFamily: 'Inter', fontSize: typography.fontSize['2xl'], fontWeight: '800', color: colors.textPrimary, textAlign: 'center' },
  sub: { fontFamily: 'Inter', fontSize: typography.fontSize.base, color: colors.textMuted, textAlign: 'center', marginTop: spacing[2] },
  statsRow: { flexDirection: 'row', gap: spacing[3], marginBottom: spacing[5] },
  statBox: { flex: 1, backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], alignItems: 'center', borderWidth: 1, borderColor: colors.borderLight },
  statValue: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  statLabel: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, marginTop: 2 },
  section: { marginBottom: spacing[5] },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing[3] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  photo: { width: 96, height: 96, borderRadius: radii.lg, backgroundColor: colors.white },
  starsRow: { flexDirection: 'row', gap: spacing[2], marginBottom: spacing[3] },
  star: { fontSize: 36, color: colors.borderMedium },
  starActive: { color: colors.marigold },
  reviewInput: { backgroundColor: colors.white, borderRadius: radii.xl, borderWidth: 1.5, borderColor: colors.borderLight, padding: spacing[4], fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, minHeight: 80 },
  submitBtn: { marginBottom: spacing[3] },
  skipBtn: { alignItems: 'center', paddingVertical: spacing[2] },
  skipText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted },
});
