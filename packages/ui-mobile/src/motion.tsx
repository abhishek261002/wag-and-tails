// Small movements shared by the screens: a press, a page arriving, a choice, a success. They are quick, play once and
// never carry information on their own. An app turns them on with enableMotion(); without it, and for anyone who has
// "remove animations" on in the phone's settings, everything simply appears in place.
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, TouchableOpacity, View,
  type DimensionValue, type StyleProp, type TouchableOpacityProps, type ViewStyle,
} from 'react-native';
import { colors, radii } from '@wag/design-tokens';

let enabled = false;
let reduced = false;
/** While the opening screen covers the app, entrances wait: otherwise they would play where nobody can see them. */
let held = false;
const waiting = new Set<() => void>();

/** Call once, before the first screen renders. With `hold`, entrances wait for releaseMotion(). */
export function enableMotion({ hold = false }: { hold?: boolean } = {}) {
  enabled = true;
  held = hold;
  AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduced = v; }).catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { reduced = v; });
}
export function releaseMotion() {
  held = false;
  waiting.forEach((go) => go());
  waiting.clear();
}
const still = () => !enabled || reduced;
/** "Remove animations" is on in the phone's settings. Ask at the moment something is about to move. */
export const reduceMotion = () => reduced;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A drop-in for TouchableOpacity that sinks very slightly under the finger. */
export function Press(props: TouchableOpacityProps) {
  return enabled ? <Sinking {...props} /> : <TouchableOpacity {...props} />;
}
function Sinking({ style, activeOpacity: _unused, onPressIn, onPressOut, children, ...rest }: TouchableOpacityProps) {
  const down = useRef(new Animated.Value(0)).current;
  const to = (v: number) => {
    if (reduced) return down.setValue(v);
    Animated.spring(down, { toValue: v, speed: v ? 60 : 28, bounciness: v ? 0 : 6, useNativeDriver: true }).start();
  };
  // The caller's own fade (a disabled button at 50%) must survive the press effect.
  const base = Number((StyleSheet.flatten(style) as ViewStyle | undefined)?.opacity ?? 1);
  return (
    <AnimatedPressable
      {...(rest as object)}
      // A moment's wait, so starting to scroll does not make every card twitch.
      unstable_pressDelay={50}
      onPressIn={(e: any) => { to(1); onPressIn?.(e); }}
      onPressOut={(e: any) => { to(0); onPressOut?.(e); }}
      style={[
        style,
        {
          opacity: down.interpolate({ inputRange: [0, 1], outputRange: [base, base * 0.92], extrapolate: 'clamp' }),
          transform: [{ scale: reduced ? 1 : down.interpolate({ inputRange: [0, 1], outputRange: [1, 0.975] }) }],
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Fades in and rises a little, once, when it first appears. `order` makes a list arrive one after another. */
export function Appear({ children, order = 0, rise = 10, style }: { children: React.ReactNode; order?: number; rise?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(still() ? 1 : 0));
  useEffect(() => {
    if (still()) { v.setValue(1); return; }
    const go = () => {
      if (still()) { v.setValue(1); return; }
      Animated.timing(v, { toValue: 1, duration: 260, delay: Math.min(order, 6) * 45, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    };
    if (!held) { go(); return () => v.stopAnimation(); }
    waiting.add(go);
    return () => { waiting.delete(go); v.stopAnimation(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Springs into place when it appears: a tick, a radio dot, a success badge. */
export function Pop({ children, from = 0.4, style }: { children?: React.ReactNode; from?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(still() ? 1 : from));
  useEffect(() => {
    if (still()) { v.setValue(1); return; }
    Animated.spring(v, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }).start();
    return () => v.stopAnimation();
  }, [v]);
  return <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>;
}

/** A scale that gives a quick nudge each time `value` changes (never on first show). */
export function useNudge(value: unknown, size = 1.2) {
  const v = useRef(new Animated.Value(1)).current;
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (still()) return;
    v.setValue(size);
    Animated.spring(v, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true }).start();
  }, [value, size, v]);
  return v;
}

/** 0 to 1 once, for a line that fills. */
export function useFill(delay = 120, duration = 380) {
  const [v] = useState(() => new Animated.Value(still() ? 1 : 0));
  useEffect(() => {
    if (still()) { v.setValue(1); return; }
    Animated.timing(v, { toValue: 1, delay, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    return () => v.stopAnimation();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** A cosine from full strength down and back, in steps small enough to look round. */
const BREATH = Array.from({ length: 17 }, (_, i) => 0.5 + 0.5 * Math.cos((i / 16) * 2 * Math.PI));

/** Breathes slowly between two strengths; used only for "loading" and "happening now". */
function useBreath(low: number) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (still()) return;
    // One single run, there and back: a loop round a sequence is restarted from JavaScript each time and stutters.
    const loop = Animated.loop(Animated.timing(v, { toValue: 0, duration: 1500, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  const [breath] = useState(() => v.interpolate({
    inputRange: BREATH.map((_, i) => i / (BREATH.length - 1)),
    outputRange: BREATH.map((b) => low + (1 - low) * b),
  }));
  return breath;
}

/** The dot beside a status that is happening right now. */
export function LiveDot({ style }: { style?: StyleProp<ViewStyle> }) {
  return <Animated.View style={[style, { opacity: useBreath(0.3) }]} />;
}

/**
 * Shows `placeholder` until `ready`, then melts it into the content. When the content is ready from the start
 * (remembered from last time) it is simply there, with no animation. The two overlap while they swap, so nothing blinks.
 */
export function Loaded({ ready, placeholder, children, style, fill = false }: { ready: boolean; placeholder: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle>; /** For a page or list that takes all the room there is. */ fill?: boolean }) {
  const strength = useRef<Animated.Value | null>(null);
  strength.current ??= new Animated.Value(ready ? 1 : 0);
  const [melting, setMelting] = useState(false);
  const was = useRef(ready);
  if (ready !== was.current) {
    // Decided while drawing, so not one frame shows the content at full strength before it starts to fade in.
    was.current = ready;
    // A new value, not a change to the old one: that would redraw other parts in the middle of drawing.
    strength.current = new Animated.Value(ready && still() ? 1 : 0);
    if (melting !== (ready && !still())) setMelting(ready && !still());
  }
  const v = strength.current;
  useEffect(() => {
    if (!ready || !melting) return;
    const run = Animated.timing(v, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) setMelting(false); });
    return () => run.stop();
  }, [ready, melting, v]);
  return (
    <View style={[fill && styles.fill, style]}>
      {ready && <Animated.View style={[fill && styles.fill, { opacity: v }]}>{children}</Animated.View>}
      {(!ready || melting) && (
        <Animated.View
          pointerEvents="none"
          style={[ready && StyleSheet.absoluteFill, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), overflow: 'hidden' }]}
        >
          {placeholder}
        </Animated.View>
      )}
    </View>
  );
}

/** Wrap your own arrangement of Bones in this: they breathe together. Match the real layout's sizes exactly. */
export function Bones({ what, style, children }: { what: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <Animated.View style={[style, { opacity: useBreath(0.5) }]} accessible accessibilityLabel={`Loading ${what}`} accessibilityRole="progressbar">
      {children}
    </Animated.View>
  );
}

/** One grey shape standing in for a line of text, a picture or a button. */
export const Bone = ({ w, h, r = 6, style }: { w: DimensionValue; h: number; r?: number; style?: ViewStyle }) => (
  <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.biscuitLight }, style]} />
);

/** Grey shapes where the content is about to be: `rows` for lists of cards, `grid` for the store's two columns. */
export function Skeleton({ kind, count = kind === 'grid' ? 4 : 3, what }: { kind: 'rows' | 'grid'; count?: number; what: string }) {
  const opacity = useBreath(0.45);
  return (
    <Animated.View style={[kind === 'grid' ? styles.grid : styles.rows, { opacity }]} accessible accessibilityLabel={`Loading ${what}`} accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, i) => (kind === 'grid' ? (
        <View key={i} style={styles.tile}>
          <Bone w="100%" h={130} r={0} />
          <View style={styles.tileText}><Bone w="80%" h={12} /><Bone w="50%" h={12} /><Bone w="35%" h={16} style={{ marginTop: 6 }} /></View>
        </View>
      ) : (
        <View key={i} style={styles.row}>
          <Bone w={52} h={52} r={26} />
          <View style={styles.rowText}><Bone w="65%" h={14} /><Bone w="85%" h={11} /><Bone w="40%" h={11} /></View>
        </View>
      )))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rows: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.borderLight, backgroundColor: colors.white },
  rowText: { flex: 1, gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, width: '100%' },
  tile: { width: '48.4%', borderRadius: 20, borderWidth: 1, borderColor: colors.borderLight, overflow: 'hidden', backgroundColor: colors.white },
  tileText: { padding: 12, gap: 7 },
});
