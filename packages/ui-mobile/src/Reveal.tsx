import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { reduceMotion } from '../hooks/useReduceMotion';

/**
 * Something that comes and goes (a small menu, a panel, a "please wait" cover): it fades in AND out, and keeps its
 * last content while it leaves. Open from the start means simply there. `instant` skips the fade in, not the fade out.
 */
export function Reveal({ open, instant, rise = 0, style, children }: { open: boolean; instant?: boolean; rise?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(open ? 1 : 0));
  const [up, setUp] = useState(open);
  const last = useRef(children);
  if (open) last.current = children;
  if (open && !up) setUp(true);
  const first = useRef(true);

  useLayoutEffect(() => { if (open && instant) v.setValue(1); }, [open, instant, v]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (open && instant) return;
    if (reduceMotion()) { v.setValue(open ? 1 : 0); if (!open) setUp(false); return; }
    const run = Animated.timing(v, { toValue: open ? 1 : 0, duration: open ? 200 : 170, easing: Easing.out(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => { if (finished && !open) setUp(false); });
    return () => run.stop();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!up) return null;
  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      // One picture while it fades, so a shadow inside does not flicker on Android.
      needsOffscreenAlphaCompositing
      renderToHardwareTextureAndroid
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}
    >
      {last.current}
    </Animated.View>
  );
}

/**
 * When `id` changes, the old content melts into the new instead of being cut. `heavy` content (a map) is not drawn a
 * second time while it leaves. `fill` is for content that takes the whole space given to it.
 */
export function Swap({ id, heavy, fill, style, children }: { id: string; heavy?: boolean; fill?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [change, setChange] = useState<{ v: Animated.Value; old: React.ReactNode }>(() => ({ v: new Animated.Value(1), old: null }));
  const shown = useRef({ id, heavy, node: children });
  if (shown.current.id !== id) {
    // Decided while drawing, with a new value each time, so no frame shows either one at the wrong strength.
    if (!reduceMotion()) setChange({ v: new Animated.Value(0), old: shown.current.heavy ? null : shown.current.node });
    shown.current = { id, heavy, node: children };
  } else {
    shown.current.node = children;
    shown.current.heavy = heavy;
  }
  const { v, old } = change;
  useEffect(() => {
    const run = Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) setChange((c) => (c.v === v && c.old ? { v, old: null } : c)); });
    return () => run.stop();
  }, [v]);
  return (
    <View style={[fill && styles.fill, style]}>
      <Animated.View key={id} style={[fill && styles.fill, { opacity: v }]}>{children}</Animated.View>
      {!!old && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>{old}</Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
