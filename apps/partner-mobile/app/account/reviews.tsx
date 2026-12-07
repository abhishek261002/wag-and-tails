import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon, ListState, BackArrow } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { format } from 'date-fns';
import { goBack } from '../../src/lib/nav';

export default function ReviewsScreen() {
  const [reviews, setReviews] = useState<any[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState<{ avg: number; count: number } | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    wagApi.partner.getReviews().then((data: any) => {
      setReviews(data.reviews ?? data ?? []);
      if (data.avg !== undefined) setStats({ avg: data.avg, count: data.count });
    }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back"><BackArrow /></TouchableOpacity>
        <Text style={styles.title}>Reviews</Text>
        <View style={{ width: 50 }} />
      </View>
      {stats && stats.count > 0 && (
        <View style={styles.statsCard}>
          <Text style={styles.avgRating}>{stats.avg.toFixed(1)}</Text>
          <View style={styles.starRow}>{Array.from({ length: Math.round(stats.avg) }, (_, i) => <Icon key={i} name="star" size={22} color={colors.marigold} variant="fill" />)}</View>
          <Text style={styles.reviewCount}>{stats.count} {stats.count === 1 ? 'review' : 'reviews'}</Text>
        </View>
      )}
      <FlatList
        data={reviews ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        renderItem={({ item: review }) => (
          <View style={styles.reviewCard}>
            <View style={styles.reviewHeader}>
              <Text style={styles.reviewerName}>{review.reviewerName}</Text>
              <View style={styles.starRow}>{Array.from({ length: review.rating }, (_, i) => <Icon key={i} name="star" size={15} color={colors.marigold} variant="fill" />)}</View>
            </View>
            {review.comment && <Text style={styles.reviewComment}>{review.comment}</Text>}
            <Text style={styles.reviewDate}>{format(new Date(review.createdAt), 'd MMM yyyy')}</Text>
          </View>
        )}
        ListEmptyComponent={
          <ListState loading={!reviews} failed={failed && !reviews} onRetry={load} what="your reviews">
          <View style={styles.empty}>
            <Icon name="star" size={44} color={colors.textDisabled} />
            <Text style={styles.emptyText}>No reviews yet</Text>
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
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  statsCard: { alignItems: 'center', padding: spacing[6], backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  avgRating: { fontFamily: 'Inter', fontSize: 56, fontWeight: '800', color: colors.brandBrown },
  starRow: { flexDirection: 'row', gap: 2 },
  reviewCount: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: spacing[1] },
  list: { padding: spacing[5], gap: spacing[3] },
  reviewCard: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing[2] },
  reviewerName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  reviewRating: { fontSize: 16, color: colors.marigold },
  reviewComment: { fontFamily: 'Inter', fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: spacing[2] },
  reviewDate: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: 16, color: colors.textMuted, marginTop: spacing[3] },
});
