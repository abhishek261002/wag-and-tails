import React from 'react';
import { StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

const ALL: Edge[] = ['top', 'right', 'bottom', 'left'];

/**
 * Keeps a page clear of the status bar and the phone's own buttons. Same use as the library's SafeAreaView, but the
 * space is known while drawing: the library adds it a moment later, so every page was first drawn under the status bar
 * and then dropped into place.
 */
export function SafeAreaView({ edges = ALL, style, ...rest }: ViewProps & { edges?: readonly Edge[] }) {
  const inset = useSafeAreaInsets();
  const own = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const pad = (side: 'Top' | 'Right' | 'Bottom' | 'Left') => {
    const across = side === 'Top' || side === 'Bottom' ? own.paddingVertical : own.paddingHorizontal;
    const mine = Number(own[`padding${side}`] ?? across ?? own.padding ?? 0);
    const edge = side.toLowerCase() as Edge;
    return mine + (edges.includes(edge) ? inset[edge] : 0);
  };
  return <View {...rest} style={[style, { paddingTop: pad('Top'), paddingRight: pad('Right'), paddingBottom: pad('Bottom'), paddingLeft: pad('Left') }]} />;
}
