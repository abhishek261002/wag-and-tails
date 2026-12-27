import React from 'react';
import { Image } from 'react-native';
import { colors } from '@wag/design-tokens';
import { Icon } from './Icon';

// The store's category pictures: line drawings on a transparent background, in the app's brown.
const IMAGES = {
  accessories: require('./storeCategoryImages/accessories.png'),
  treats: require('./storeCategoryImages/treats.png'),
  food: require('./storeCategoryImages/food.png'),
  shampoo: require('./storeCategoryImages/shampoo.png'),
  leash: require('./storeCategoryImages/leash.png'),
  harness: require('./storeCategoryImages/harness.png'),
  bed: require('./storeCategoryImages/bed.png'),
  jacket: require('./storeCategoryImages/jacket.png'),
} as const;
export type StoreCategoryIconName = keyof typeof IMAGES;

/** The tile behind a category picture. */
export function storeCategoryTile(_index: number = 0) {
  return '#F6ECE4';
}

/** Which picture fits a category, from its name on the website ("Collars & Leashes" → the collar and lead). */
export function storeCategoryIconName(name: string): StoreCategoryIconName | null {
  const n = name.toLowerCase();
  if (/shampoo|groom|conditioner|brush/.test(n)) return 'shampoo';
  if (/treat|biscuit|chew/.test(n)) return 'treats';
  if (/food|kibble|meal/.test(n)) return 'food';
  if (/collar|leash|lead/.test(n)) return 'leash';
  if (/harness/.test(n)) return 'harness';
  if (/bed|mat|cushion/.test(n)) return 'bed';
  if (/jacket|coat|shirt|cloth|wear|sweater/.test(n)) return 'jacket';
  if (/accessor|bow|toy/.test(n)) return 'accessories';
  return null;
}

/** A store category's picture. A category with no picture of its own gets the shopping bag. */
export const StoreCategoryIcon = React.memo(function StoreCategoryIcon({ category, size = 44 }: { category: string; size?: number }) {
  const name = storeCategoryIconName(category);
  if (!name) return <Icon name="bag" size={size * 0.6} color={colors.brandBrown} />;
  return <Image source={IMAGES[name]} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors />;
});
