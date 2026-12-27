import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import maplibregl from 'maplibre-gl';
import { colors, spacing, radii } from '@wag/design-tokens';
import { getMapStyle } from './mapsConfig';
import type { LiveMapViewProps } from './LiveMapView.types';
import { ICON_PATHS } from './iconPaths';

// The same line icons as the app, as DOM for the map's markers.
function iconSvg(name: keyof typeof ICON_PATHS, size: number, color: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name].replace(/currentColor/g, color)}</svg>`;
}
function partnerMarkerEl(follow: boolean) {
  const el = document.createElement('div');
  if (follow) {
    el.style.cssText = 'width:22px;height:22px;border-radius:11px;background:#2563EB;border:3px solid #fff;box-sizing:border-box';
  } else {
    el.style.cssText = 'width:34px;height:34px;border-radius:17px;background:#fff;border:2px solid #4A1E0B;box-sizing:border-box;display:flex;align-items:center;justify-content:center';
    el.innerHTML = iconSvg('paw', 18, '#4A1E0B');
  }
  return el;
}

const ROUTE_SOURCE_ID = 'wag-route';
const ROAD_SOURCE_ID = 'wag-road';
let cssInjected = false;

// maplibre-gl ships its own CSS; Metro's web bundler has no CSS-import
// loader, so it's injected as a <link> at runtime instead of `import
// 'maplibre-gl/dist/maplibre-gl.css'`.
function ensureMaplibreCss() {
  if (cssInjected || typeof document === 'undefined') return;
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css';
  document.head.appendChild(link);
}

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
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function LiveMapView({ partner, destination, height = 240, route, etaSeconds, follow = false, onUserPan, trail, partnerPhotoUrl, square = false }: LiveMapViewProps) {
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const partnerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [ready, setReady] = useState(false);
  const shownRef = useRef<{ lat: number; lng: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    ensureMaplibreCss();
    if (!containerRef.current || mapRef.current) return;

    const center = partner ?? destination;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getMapStyle() as any,
      center: center ? [center.lng, center.lat] : [77.209, 28.6139],
      zoom: 13,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // A drag by the user (not our own camera moves) switches follow mode off.
    map.on('dragstart', () => onUserPan?.());
    map.on('load', () => {
      map.addSource(ROUTE_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } },
      });
      map.addLayer({
        id: ROUTE_SOURCE_ID,
        type: 'line',
        source: ROUTE_SOURCE_ID,
        paint: { 'line-color': '#8B5E34', 'line-width': 3, 'line-dasharray': [2, 1.5] },
      });
      // The road route: white casing under a blue line, drawn only when a real route is supplied.
      map.addSource(ROAD_SOURCE_ID, { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } });
      map.addLayer({ id: `${ROAD_SOURCE_ID}-casing`, type: 'line', source: ROAD_SOURCE_ID, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 9 } });
      map.addLayer({ id: ROAD_SOURCE_ID, type: 'line', source: ROAD_SOURCE_ID, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2563EB', 'line-width': 5 } });
      // A dog walk's path so far: white casing under an orange line.
      map.addSource('wag-trail', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } });
      map.addLayer({ id: 'wag-trail-casing', type: 'line', source: 'wag-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 9 } });
      map.addLayer({ id: 'wag-trail', type: 'line', source: 'wag-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#F07B2C', 'line-width': 5 } });
      setReady(true);
    });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Map is created once; marker/route updates happen in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    if (partner) {
      if (!partnerMarkerRef.current) {
        const el = partnerMarkerEl(follow);
        if (partnerPhotoUrl && !follow) {
          el.style.cssText = 'width:50px;height:50px;border-radius:25px;background:#fff;border:3px solid #F07B2C;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.2)';
          const img = document.createElement('img');
          img.src = partnerPhotoUrl;
          img.style.cssText = 'width:40px;height:40px;border-radius:20px;object-fit:cover';
          el.innerHTML = '';
          el.appendChild(img);
        }
        el.dataset['follow'] = follow ? '1' : '0';
        partnerMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([partner.lng, partner.lat]).addTo(map);
        shownRef.current = { lat: partner.lat, lng: partner.lng };
      } else {
        const wantDot = follow;
        const old = partnerMarkerRef.current.getElement();
        if (!partnerPhotoUrl && (old.dataset['follow'] === '1') !== wantDot) {
          const fresh = partnerMarkerEl(wantDot);
          old.style.cssText = fresh.style.cssText;
          old.innerHTML = fresh.innerHTML;
          old.dataset['follow'] = wantDot ? '1' : '0';
        }
        // Glide from where the marker is to the new fix over ~0.9 s instead of jumping.
        const from = shownRef.current ?? { lat: partner.lat, lng: partner.lng };
        const start = performance.now();
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / 900);
          const cur = { lat: from.lat + (partner.lat - from.lat) * t, lng: from.lng + (partner.lng - from.lng) * t };
          partnerMarkerRef.current?.setLngLat([cur.lng, cur.lat]);
          shownRef.current = cur;
          if (t < 1) rafRef.current = requestAnimationFrame(step);
        };
        rafRef.current = requestAnimationFrame(step);
      }
    }

    if (destination) {
      if (!destMarkerRef.current) {
        const el = document.createElement('div');
        el.style.lineHeight = '0';
        el.innerHTML = iconSvg('pin', 34, '#B3261E');
        destMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([destination.lng, destination.lat]).addTo(map);
      } else {
        destMarkerRef.current.setLngLat([destination.lng, destination.lat]);
      }
    }

    const walkedPath = trail && trail.length >= 2 ? trail.map((p) => [p.lng, p.lat]) : [];
    (map.getSource('wag-trail') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: walkedPath } });
    if (trail && trail.length > 0) {
      const s = trail[0]!;
      if (!startMarkerRef.current) {
        const el = document.createElement('div');
        el.style.cssText = 'width:14px;height:14px;border-radius:7px;background:#4A1E0B;border:3px solid #fff;box-sizing:border-box';
        startMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map);
      } else startMarkerRef.current.setLngLat([s.lng, s.lat]);
    }

    const hasRoute = !!route && route.length >= 2;
    const road = map.getSource(ROAD_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    road?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: hasRoute ? route!.map((p) => [p.lng, p.lat]) : [] } });
    const source = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: !hasRoute && partner && destination ? [[partner.lng, partner.lat], [destination.lng, destination.lat]] : [] },
    });

    if (follow && partner) {
      // Navigation mode: stay on the partner, turn with their heading, tilt like a driving app.
      map.easeTo({ center: [partner.lng, partner.lat], bearing: partner.heading ?? 0, pitch: 45, zoom: 17, duration: 800 });
    } else if (partner && (destination || (trail && trail.length > 0))) {
      const bounds = new maplibregl.LngLatBounds([partner.lng, partner.lat], [partner.lng, partner.lat]);
      if (destination) bounds.extend([destination.lng, destination.lat]);
      for (const p of trail ?? []) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 600, pitch: 0, bearing: 0 });
    } else if (partner) {
      map.easeTo({ center: [partner.lng, partner.lat], duration: 600 });
    }
  }, [ready, follow, route, partner?.lat, partner?.lng, partner?.heading, destination?.lat, destination?.lng, trail?.length, partnerPhotoUrl]);

  const distanceKm = partner && destination
    ? haversineKm(partner.lat, partner.lng, destination.lat, destination.lng)
    : null;

  return (
    <View style={[styles.wrap, { height }, square && { borderRadius: 0 }]}>
      <div ref={containerRef} style={{ width: '100%', height: '100%', borderRadius: radii.xl as any, overflow: 'hidden' }} />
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

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radii.xl, overflow: 'hidden', position: 'relative', backgroundColor: colors.borderLight },
  distancePill: { position: 'absolute', bottom: spacing[3], left: spacing[3], backgroundColor: colors.white, borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: spacing[1], shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  distanceText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.textPrimary },
});
