import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Skeleton, inr, BackArrow } from '@wag/ui-mobile';
import { format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from '../../src/components/Screen';
import { colors, spacing, radii } from '@wag/design-tokens';
import type { WebsiteBooking } from '@wag/api-client';
import { wagApi } from '../../src/lib/api';
import { goBack } from '../../src/lib/nav';
import { errorMessage } from '../../src/lib/website';
import { useRemembered } from '../../src/lib/cached';

/** The website sends "2026-12-31". */
const niceDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? format(new Date(`${d}T00:00:00`), 'EEE, d MMM yyyy') : d);

// Bookings made on wagandtails.in or by phone with the same mobile number (one identity, ground rule 4).
export default function WebsiteBookingsScreen() {
  const [list, setList] = useRemembered<WebsiteBooking[]>('website-bookings');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    wagApi.website.websiteBookings()
      .then((r) => setList(r.bookings ?? []))
      .catch((e) => setError(errorMessage(e, 'Could not load your bookings')));
  }, []);
  useFocusEffect(load);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back"><BackArrow /></TouchableOpacity>
        <Text style={styles.title}>Website & phone bookings</Text>
        <View style={{ width: 50 }} />
      </View>
      {!list ? (
        error ? (
          <TouchableOpacity onPress={load} accessibilityRole="button" style={{ padding: spacing[5] }}><Text style={styles.error}>{error}. Tap to try again.</Text></TouchableOpacity>
        ) : <View style={{ paddingHorizontal: spacing[5], paddingTop: spacing[4] }}><Skeleton kind="rows" what="your bookings" /></View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(b) => b.ref}
          contentContainerStyle={styles.list}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : null}
          renderItem={({ item: b }) => (
            <TouchableOpacity
              style={styles.card}
              disabled={!b.bookingId}
              onPress={() => b.bookingId && router.push({ pathname: '/booking/[id]', params: { id: b.bookingId } } as any)}
              accessibilityRole="button"
            >
              <View style={styles.cardTop}>
                <Text style={styles.pkg}>{b.package}</Text>
                <Text style={[styles.status, b.status === 'Cancelled' && { color: colors.error }, b.status === 'Completed' && { color: colors.success }]}>{b.status}</Text>
              </View>
              <Text style={styles.meta}>{niceDate(b.date)} · {b.slot}</Text>
              {b.pet ? <Text style={styles.meta}>{b.pet}</Text> : null}
              <Text style={styles.meta}>{inr(b.total)}{b.payMode ? ` · ${b.payMode}` : ''} · {b.source} · {b.ref}{b.groomer ? ` · ${b.groomer}` : ''}</Text>
            </TouchableOpacity>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No website or phone bookings with this number yet.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  list: { paddingHorizontal: spacing[5], paddingBottom: spacing[10], gap: spacing[3] },
  card: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  pkg: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, flex: 1, paddingRight: spacing[2] },
  status: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.brandBrown },
  meta: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: 2 },
  empty: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing[8] },
  error: { fontFamily: 'Inter', fontSize: 13, color: colors.error, marginBottom: spacing[3] },
});
