import React, { useMemo } from 'react';
import { SvgXml } from 'react-native-svg';
import type { Maneuver } from '@wag/shared-types';

// Our own turn arrows and sound icon for the navigation screen, so they look the same on every phone
// (emoji are drawn by each phone maker). Left turns are drawn once; right turns mirror them.
const LEFT: Record<string, string> = {
  'turn-left': '<path d="M18 20v-7a3 3 0 0 0-3-3H6"/><path d="m10 5-5 5 5 5"/>',
  'slight-left': '<path d="M18 20 8 9"/><path d="M8 15V9h6"/>',
  'sharp-left': '<path d="M19 5h-7a4 4 0 0 0-4 4v10"/><path d="m4 15 4 4 4-4"/>',
};
const OTHER: Partial<Record<Maneuver, string>> = {
  uturn: '<path d="M7 20V9a4 4 0 0 1 8 0v11"/><path d="m11 16 4 4 4-4"/>',
  roundabout: '<circle cx="12" cy="15" r="4"/><path d="M12 11V3"/><path d="m9 6 3-3 3 3"/>',
  merge: '<path d="M7 20c0-5 5-6 5-11V4"/><path d="m8 8 4-4 4 4"/>',
  arrive: '<path d="M12 21s6-5.6 6-11a6 6 0 0 0-12 0c0 5.4 6 11 6 11Z"/><circle cx="12" cy="10" r="2"/>',
};
const STRAIGHT = '<path d="M12 20V5"/><path d="m6 11 6-6 6 6"/>';

function body(m: Maneuver): string {
  const right = m.endsWith('-right');
  const left = LEFT[right ? m.replace('-right', '-left') : m];
  if (left) return right ? `<g transform="translate(24 0) scale(-1 1)">${left}</g>` : left;
  return OTHER[m] ?? STRAIGHT;
}

function svg(inner: string, size: number, color: string, width: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

export function TurnIcon({ maneuver, size = 34, color = '#FFFFFF' }: { maneuver: Maneuver; size?: number; color?: string }) {
  const xml = useMemo(() => svg(body(maneuver), size, color, 2.6), [maneuver, size, color]);
  return <SvgXml xml={xml} width={size} height={size} />;
}

const SPEAKER = '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/>';
export function SpeakerIcon({ on, size = 22, color = '#4A1E0B' }: { on: boolean; size?: number; color?: string }) {
  const xml = useMemo(
    () => svg(on ? `${SPEAKER}<path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>` : `${SPEAKER}<path d="m16 9.5 5 5m0-5-5 5"/>`, size, color, 2.2),
    [on, size, color],
  );
  return <SvgXml xml={xml} width={size} height={size} />;
}
