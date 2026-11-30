import React from 'react';
import { View, Text, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import { useCartCount } from '@wag/ui-mobile';
import { cart } from '../store/cart';

/** The number on the cart icon. It listens on its own, so a new number does not redraw the whole product grid. */
export function CartCountBadge({ style, textStyle }: { style: StyleProp<ViewStyle>; textStyle: StyleProp<TextStyle> }) {
  const count = useCartCount(cart);
  if (count <= 0) return null;
  return <View style={style}><Text style={textStyle}>{count > 99 ? '99+' : count}</Text></View>;
}
