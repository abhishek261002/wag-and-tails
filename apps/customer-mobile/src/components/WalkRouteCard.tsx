import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Bone, Bones, Loaded, LiveMapView, Icon } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { useCached } from '../lib/cached';
import { useSettled } from '../hooks/useSettled';
import { TextBone } from './TextBone';

/** A finished walk's route on a map, with how far and how long. Hidden when the walk has no recorded path. */
export function WalkRouteCard({ bookingId }: { bookingId: string }) {
  const { data: track, loading } = useCached(`walk-track:${bookingId}`, () => wagApi.bookings.getWalkTrack(bookingId));
  const settled = useSettled();
  if (!loading && (!track || track.points.length < 2)) return null;
  const minutes = !track ? null : track.durationSeconds != null ? Math.round(track.durationSeconds / 60) : track.durationMinutes;
  const end = track?.points[track.points.length - 1];
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name="route" size={18} color={colors.marigoldDark} />
        <Text style={styles.title}>Walk route</Text>
        <Loaded ready={!!track} placeholder={<Bones what="the walk route"><TextBone style={styles.figures} w={96} /></Bones>}>
          <Text style={styles.figures}>{((track?.distanceMeters ?? 0) / 1000).toFixed(2)} km{minutes ? ` · ${minutes} min` : ''}</Text>
        </Loaded>
      </View>
      {track && end && settled
        ? <LiveMapView height={220} partner={{ lat: end.lat, lng: end.lng, label: 'Finish' }} destination={null} trail={track.points} />
        : <Bone w="100%" h={220} r={radii.xl} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 20, borderWidth: 1, borderColor: colors.borderLight, padding: spacing[3], marginBottom: spacing[4] },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[1], paddingBottom: spacing[3] },
  title: { flex: 1, fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  figures: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textSecondary },
});
