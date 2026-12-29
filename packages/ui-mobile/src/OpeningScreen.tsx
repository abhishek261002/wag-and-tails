import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@wag/design-tokens';

/** The app's assets/opening.json. The phone's own opening picture is made from the same file (plugins/withSmoothAndroid.js), so the two are one. */
export interface OpeningArt { size: number; logo: string; name: string; tag?: string; est: string; estOpacity: number; bar: { x: number; y: number; w: number; h: number }; holdAt: number }
const BG = '#4B1E01';
const WAITING = 0.92;

/**
 * Logo, WAG & TAILS (PARTNER under it in the partner app), EST. 2022 and the loading bar. The words are outlines, so they look the same before any font has
 * loaded. The phone shows this picture by itself from the first moment, before our code runs; this
 * carries on from it, lets the bar creep while the first page is fetched, fills it once `ready`, and fades away.
 */
export function OpeningScreen({ art, ready, onDrawn, onFade, onDone }: { art: OpeningArt; ready: boolean; onDrawn: () => void; onFade: () => void; onDone: () => void }) {
  const { size, logo, name, tag, est, estOpacity, bar, holdAt } = art;
  const [gone, setGone] = useState(false);
  // From where the phone's own bar usually is when we take over.
  const fill = useRef(new Animated.Value(holdAt - 0.03)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const creep = Animated.timing(fill, { toValue: WAITING, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: true });
    creep.start();
    return () => creep.stop();
  }, [fill]);

  useEffect(() => {
    if (!ready) return;
    let fading: Animated.CompositeAnimation | null = null;
    const finish = Animated.timing(fill, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true });
    finish.start(({ finished }) => {
      if (!finished) return;
      onFade();
      fading = Animated.timing(fade, { toValue: 0, duration: 280, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      fading.start(({ finished: over }) => { if (over) { setGone(true); onDone(); } });
    });
    return () => { finish.stop(); fading?.stop(); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.wrap, { opacity: fade }]}
      // Two frames later the picture is really on the screen, and the phone's own may go.
      onLayout={() => requestAnimationFrame(() => requestAnimationFrame(onDrawn))}
      accessible
      accessibilityLabel="Wag & Tails is loading"
    >
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Path d={logo} fill={colors.white} fillRule="evenodd" />
          <Path d={name} fill={colors.white} />
          {!!tag && <Path d={tag} fill={colors.marigold} />}
          <Path d={est} fill={colors.white} fillOpacity={estOpacity} />
        </Svg>
        <View style={[styles.track, { left: bar.x, top: bar.y, width: bar.w, height: bar.h, borderRadius: bar.h / 2 }]}>
          <Animated.View style={[styles.bar, { width: bar.w, height: bar.h, borderRadius: bar.h / 2 }, { transform: [{ translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-bar.w, 0] }) }] }]} />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: BG, alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 1000 },
  track: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  bar: { backgroundColor: colors.marigold },
});
