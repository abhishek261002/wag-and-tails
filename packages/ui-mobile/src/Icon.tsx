import React, { memo } from 'react';
import { SvgAst, parse, type JsxAST } from 'react-native-svg';
import { colors } from '@wag/design-tokens';
import { ICON_PATHS, type IconName } from './iconPaths';

export type { IconName };

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  // 'stroke' is the prototype default; 'fill' mirrors its icoFill() variant,
  // used for the small solid glyphs (active tab, filled star).
  variant?: 'stroke' | 'fill';
}

// Each icon's drawing is read once and shared: a list full of icons would otherwise read the same few again per row.
const drawings = new Map<string, JsxAST | null>();

function drawing(name: IconName, size: number, color: string, variant: 'stroke' | 'fill') {
  const key = `${name}|${size}|${color}|${variant}`;
  const known = drawings.get(key);
  if (known !== undefined) return known;
  const body = ICON_PATHS[name] ?? '';
  const attrs =
    variant === 'fill'
      ? `fill="${color}" stroke="${color}" stroke-width="1.4" stroke-linejoin="round"`
      : `fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`;
  // currentColor has no cascade to inherit from in react-native-svg, so the
  // resolved colour is substituted into the path data directly.
  const resolved = body.replace(/currentColor/g, color);
  const made = parse(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ${attrs}>${resolved}</svg>`);
  drawings.set(key, made);
  return made;
}

// Mirrors ico()/icoFill() in the prototype's ui.js — same 24px viewBox and
// stroke weights, so icons sit on the same optical grid as the design.
export const Icon = memo(function Icon({ name, size = 20, color = colors.textPrimary, variant = 'stroke' }: IconProps) {
  return <SvgAst ast={drawing(name, size, color, variant)} override={{ width: size, height: size }} />;
});
