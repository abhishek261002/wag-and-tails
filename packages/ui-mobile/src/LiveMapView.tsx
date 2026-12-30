import React, { useRef, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { Map, Camera, Marker, GeoJSONSource, Layer, type CameraRef } from '@maplibre/maplibre-react-native';
import { colors, spacing, radii } from '@wag/design-tokens';
import { getMapStyle } from './mapsConfig';
import type { LiveMapViewProps } from './LiveMapView.types';
import { Icon } from './Icon';

// Native counterpart of LiveMapView.web.tsx. Both draw the same MapLibre style (Ola Maps once a key is
// configured, OpenStreetMap until then), so Android and iOS need no Google or Apple map account.
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function etaLabel(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

const MOVE_MS = 900;

export function LiveMapView({ partner, destination, height = 240, route, etaSeconds, follow = false, onUserPan, trail, partnerPhotoUrl, square = false }: LiveMapViewProps) {
  const cameraRef = useRef<CameraRef>(null);
  const style = useMemo(() => getMapStyle(), []);
  // Camera moves asked for before the map has loaded are lost, so they are made again once it is ready.
  const [ready, setReady] = useState(false);

  // Frame both ends, unless we are following the partner around in navigation mode.
  useEffect(() => {
    if (follow || !cameraRef.current) return;
    const pts = [partner, destination, ...(trail ?? [])].filter(Boolean) as { lat: number; lng: number }[];
    if (pts.length === 0) return;
    if (pts.length === 1) {
      cameraRef.current.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 15, duration: 600 });
      return;
    }
    const lngs = pts.map((p) => p.lng);
    const lats = pts.map((p) => p.lat);
    cameraRef.current.fitBounds(
      [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
      { padding: { top: 60, right: 60, bottom: 60, left: 60 }, duration: 600 }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, partner?.lat, partner?.lng, destination?.lat, destination?.lng, trail?.length, ready]);

  // Navigation mode: centre on the partner and turn with their heading, like a driving app.
  useEffect(() => {
    if (!follow || !partner || !cameraRef.current) return;
    cameraRef.current.easeTo({ center: [partner.lng, partner.lat], bearing: partner.heading ?? 0, pitch: 45, zoom: 17, duration: 800 });
  }, [follow, partner?.lat, partner?.lng, partner?.heading, ready]);

  const distanceKm = partner && destination
    ? haversineKm(partner.lat, partner.lng, destination.lat, destination.lng)
    : null;

  const initialCenter = partner ?? destination ?? trail?.[trail.length - 1];
  // A route to show (a finished walk): the map opens already framed on all of it, not zoomed on one point.
  const initialBounds = useMemo(() => {
    const pts = [partner, destination, ...(trail ?? [])].filter(Boolean) as { lat: number; lng: number }[];
    if (!trail || trail.length < 2 || pts.length < 2) return null;
    const lngs = pts.map((p) => p.lng); const lats = pts.map((p) => p.lat);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)] as [number, number, number, number];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail?.length]);
  const hasRoute = !!route && route.length >= 2;
  const lineCoords = hasRoute
    ? route!.map((p) => [p.lng, p.lat])
    : partner && destination
      ? [[partner.lng, partner.lat], [destination.lng, destination.lat]]
      : null;
  const hasTrail = !!trail && trail.length >= 2;
  const walked = useMemo(
    () => (hasTrail ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail!.map((p) => [p.lng, p.lat]) } } as const) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasTrail, trail?.length, trail?.[trail.length - 1]?.lat, trail?.[trail.length - 1]?.lng]
  );
  const line = useMemo(
    () => (lineCoords ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: lineCoords } } as const) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(lineCoords)]
  );

  // Nobody's position is known yet: hold the space instead of opening on some other city.
  if (!initialCenter) return <View style={[styles.wrap, { height }, square && { borderRadius: 0 }]} />;

  return (
    <View style={[styles.wrap, { height }, square && { borderRadius: 0 }]}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={style as any}
        logo={false}
        compass={!follow}
        onDidFinishLoadingMap={() => setReady(true)}
        onRegionIsChanging={(e) => { if (e.nativeEvent.userInteraction) onUserPan?.(); }}
      >
        <Camera
          ref={cameraRef}
          maxZoom={18}
          initialViewState={initialBounds
            ? { bounds: initialBounds, padding: { top: 50, right: 50, bottom: 50, left: 50 } }
            : { center: [initialCenter.lng, initialCenter.lat], zoom: 13 }}
        />
        {line && (
          // Each layer has its own key: MapLibre re-keys children by position, so without keys the dashed estimate layer was
          // reused for the real route and crashed with "`id` cannot be changed" the moment the route arrived.
          // MapLibre injects a `source` prop into every direct child, so these must be the layers themselves:
          // a Fragment (or any wrapper) would receive the prop and React rejects it.
          <GeoJSONSource id="wag-route" data={line as any}>
            {hasRoute && <Layer key="casing" type="line" id="wag-route-casing" paint={{ 'line-color': '#FFFFFF', 'line-width': 9 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />}
            {hasRoute && <Layer key="line" type="line" id="wag-route-line" paint={{ 'line-color': '#2563EB', 'line-width': 5 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />}
            {!hasRoute && <Layer key="estimate" type="line" id="wag-route-estimate" paint={{ 'line-color': '#8B5E34', 'line-width': 3, 'line-dasharray': [2, 1.5] }} />}
          </GeoJSONSource>
        )}
        {walked && (
          <GeoJSONSource id="wag-trail" data={walked as any}>
            <Layer key="trail-casing" type="line" id="wag-trail-casing" paint={{ 'line-color': '#FFFFFF', 'line-width': 9 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
            <Layer key="trail-line" type="line" id="wag-trail-line" paint={{ 'line-color': colors.marigold, 'line-width': 5 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          </GeoJSONSource>
        )}
        {trail && trail.length > 0 && (
          <Marker id="wag-trail-start" lngLat={[trail[0]!.lng, trail[0]!.lat]} anchor="center">
            <View style={styles.startDot} />
          </Marker>
        )}
        {destination && (
          <Marker id="wag-destination" lngLat={[destination.lng, destination.lat]} anchor="bottom">
            <View><Icon name="pin" size={34} color={colors.error} /></View>
          </Marker>
        )}
        {partner && <PartnerMarker partner={partner} follow={follow} photoUrl={partnerPhotoUrl} />}
      </Map>
      {(etaSeconds != null || distanceKm != null) && (
        <View style={styles.distancePill}>
          <Text style={styles.distanceText}>
            {etaSeconds != null ? `Arriving in ${etaLabel(etaSeconds)}` : distanceKm! < 1 ? `${Math.round(distanceKm! * 1000)} m away` : `${distanceKm!.toFixed(1)} km away`}
          </Text>
        </View>
      )}
    </View>
  );
}

/** By itself, so gliding redraws only the marker and not the whole map with its lines. */
function PartnerMarker({ partner, follow, photoUrl }: { partner: { lat: number; lng: number }; follow: boolean; photoUrl?: string | null }) {
  // The marker glides to each new fix instead of jumping, so movement looks continuous.
  const [shown, setShown] = useState({ lat: partner.lat, lng: partner.lng });
  const shownRef = useRef(shown);
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    const from = shownRef.current;
    const to = { lat: partner.lat, lng: partner.lng };
    if (from.lat === to.lat && from.lng === to.lng) return;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / MOVE_MS);
      const cur = { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
      shownRef.current = cur;
      setShown(cur);
      rafRef.current = t < 1 ? requestAnimationFrame(tick) : null;
    };
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current != null) cancelAnimationFrame(rafRef.current); };
  }, [partner.lat, partner.lng]);
  return (
    <Marker id="wag-partner" lngLat={[shown.lng, shown.lat]} anchor="center">
      {photoUrl && !follow ? (
        <View style={styles.photoRing}><Image source={{ uri: photoUrl }} style={styles.photo} /></View>
      ) : (
        <View style={follow ? styles.followDot : styles.partnerBadge}>{!follow && <Icon name="paw" size={18} color={colors.brandBrown} />}</View>
      )}
    </Marker>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radii.xl, overflow: 'hidden', position: 'relative', backgroundColor: colors.borderLight },
  startDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.brandBrown, borderWidth: 3, borderColor: colors.white },
  photoRing: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.white, borderWidth: 3, borderColor: colors.marigold, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  photo: { width: 40, height: 40, borderRadius: 20 },
  followDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#2563EB', borderWidth: 3, borderColor: colors.white },
  partnerBadge: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.brandBrown, alignItems: 'center', justifyContent: 'center' },
  distancePill: { position: 'absolute', bottom: spacing[3], left: spacing[3], backgroundColor: colors.white, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: spacing[1], shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  distanceText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.textPrimary },
});
