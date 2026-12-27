import React from 'react';
import { StyleSheet, Text, View, type DimensionValue, type StyleProp, type TextStyle } from 'react-native';
import { Bone } from '@wag/ui-mobile';

/** A grey bar standing in for one line in this text style. It takes exactly that line's room, at any font size. */
export function TextBone({ style, w, color }: { style: StyleProp<TextStyle>; w: DimensionValue; color?: string }) {
  const { marginTop, minHeight, maxWidth: _m, ...font } = StyleSheet.flatten(style) ?? {};
  return (
    <View style={{ marginTop, minHeight, width: w, justifyContent: 'center' }}>
      <Text style={[font, styles.clear]} numberOfLines={1}>{'\u00A0'}</Text>
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <Bone w="100%" h={Math.round((font.fontSize ?? 13) * 0.85)} style={color ? { backgroundColor: color } : undefined} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ clear: { color: 'transparent' }, center: { justifyContent: 'center' } });
