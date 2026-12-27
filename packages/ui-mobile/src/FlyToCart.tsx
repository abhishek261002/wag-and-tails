import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Animated, Easing, AccessibilityInfo } from 'react-native';
import { Image } from 'expo-image';
import { colors } from '@wag/design-tokens';
import { Icon } from './Icon';

const SIZE = 56;
const DURATION = 750;
const STEPS = 20;

interface Flight {
  id: number;
  imageUrl?: string | null;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void } | null;

const centre = (node: Measurable) =>
  new Promise<{ x: number; y: number } | null>((resolve) => {
    if (!node) return resolve(null);
    node.measureInWindow((x, y, width, height) => resolve(width ? { x: x + width / 2, y: y + height / 2 } : null));
  });

/**
 * "Added to cart" animation: a small copy of the product lifts off, arcs into the cart icon and the icon bounces.
 * Put `overlay` last inside the screen's root view, `targetRef` on the cart button, wrap the cart icon in an
 * Animated.View scaled by `bounce`, and call fly(sourceView, imageUrl) when something is added.
 */
export function useFlyToCart() {
  const targetRef = useRef<View>(null);
  const originRef = useRef<View>(null);
  const bounce = useRef(new Animated.Value(1)).current;
  const sky = useRef<Sky>(null);
  const nextId = useRef(0);
  const reduceMotion = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduceMotion.current = v; }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { reduceMotion.current = v; });
    return () => sub.remove();
  }, []);

  const pop = useCallback(() => {
    bounce.setValue(1);
    Animated.sequence([
      Animated.timing(bounce, { toValue: 1.4, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 1, friction: 3.5, tension: 140, useNativeDriver: true }),
    ]).start();
  }, [bounce]);

  const fly = useCallback(async (source: Measurable, imageUrl?: string | null) => {
    if (reduceMotion.current) return pop();
    const [origin, from, to] = await Promise.all([
      // The overlay's own corner: window positions include any bar above the screen.
      new Promise<{ x: number; y: number }>((resolve) => {
        if (!originRef.current) return resolve({ x: 0, y: 0 });
        originRef.current.measureInWindow((x, y) => resolve({ x, y }));
      }),
      centre(source),
      centre(targetRef.current),
    ]);
    if (!from || !to) return pop();
    const id = ++nextId.current;
    sky.current?.launch({ id, imageUrl, from: { x: from.x - origin.x, y: from.y - origin.y }, to: { x: to.x - origin.x, y: to.y - origin.y } });
  }, [pop]);

  const overlay = useMemo(() => (
    <View ref={originRef} style={StyleSheet.absoluteFill} pointerEvents="none" collapsable={false}>
      <Flights ref={sky} onLand={pop} />
    </View>
  ), [pop]);

  return { targetRef, bounce, fly, overlay };
}

interface Sky { launch: (flight: Flight) => void }

/** Keeps the copies in the air by itself, so the screen underneath is not redrawn as one lifts off or lands. */
function Flights({ ref, onLand }: { ref: React.Ref<Sky>; onLand: () => void }) {
  const [flights, setFlights] = useState<Flight[]>([]);
  useImperativeHandle(ref, () => ({ launch: (flight) => setFlights((f) => [...f, flight]) }), []);
  const land = useCallback((id: number) => {
    setFlights((f) => f.filter((x) => x.id !== id));
    onLand();
  }, [onLand]);
  return <>{flights.map((f) => <Flyer key={f.id} flight={f} onDone={land} />)}</>;
}

function Flyer({ flight, onDone }: { flight: Flight; onDone: (id: number) => void }) {
  const t = useRef(new Animated.Value(0)).current;

  // A curve that lifts above the product first, then sweeps into the cart (quadratic Bezier, sampled).
  const path = useMemo(() => {
    const { from, to } = flight;
    const peak = { x: from.x + (to.x - from.x) * 0.15, y: Math.min(from.y, to.y) - 90 };
    const input: number[] = [];
    const x: number[] = [];
    const y: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      const p = i / STEPS;
      const q = 1 - p;
      input.push(p);
      x.push(q * q * from.x + 2 * q * p * peak.x + p * p * to.x - SIZE / 2);
      y.push(q * q * from.y + 2 * q * p * peak.y + p * p * to.y - SIZE / 2);
    }
    return { input, x, y };
  }, [flight]);

  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.inOut(Easing.cubic), useNativeDriver: true })
      .start(() => onDone(flight.id));
  }, [t, flight.id, onDone]);

  return (
    <Animated.View
      // Shrinks into the cart rather than fading: a see-through view with a shadow flickers on Android.
      style={[styles.flyer, {
        transform: [
          { translateX: t.interpolate({ inputRange: path.input, outputRange: path.x }) },
          { translateY: t.interpolate({ inputRange: path.input, outputRange: path.y }) },
          { scale: t.interpolate({ inputRange: [0, 0.18, 0.55, 1], outputRange: [0.4, 1.15, 0.85, 0.2] }) },
        ],
      }]}
    >
      {flight.imageUrl
        ? <Image source={{ uri: flight.imageUrl }} style={styles.image} contentFit="cover" cachePolicy="memory-disk" transition={0} />
        : <Icon name="bag" size={24} color={colors.brandBrown} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flyer: {
    position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden',
    backgroundColor: colors.white, borderWidth: 2, borderColor: colors.marigold, alignItems: 'center', justifyContent: 'center',
    elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
  image: { width: '100%', height: '100%' },
});
