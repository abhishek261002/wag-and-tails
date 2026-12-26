import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { colors } from '@wag/design-tokens';

/** The native splash's colour (app.json), so the hand-over from it to this screen does not flash. */
const SPLASH_BG = '#4B1E01';
const BAR_W = 140;

/**
 * The opening screen after the native splash: the app's logo, "WAG & TAILS", "EST. 2022" and a slim orange bar
 * that fills once, then the screen fades away. The native splash cannot animate, so this takes over from it.
 * The app renders underneath meanwhile, so nothing waits on it; it only blocks touches while it is showing.
 */
export function BrandLoading({ logo, durationMs = 1100, onFade, onDone }: { logo: ImageSourcePropType; durationMs?: number; /** The screen starts to fade: what is underneath is about to be seen. */ onFade?: () => void; onDone?: () => void }) {
  const [gone, setGone] = useState(false);
  const fill = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const run = Animated.sequence([
      Animated.timing(fill, { toValue: 1, duration: durationMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]);
    run.start(() => { setGone(true); onDone?.(); });
    const t = setTimeout(() => onFade?.(), durationMs);
    return () => { clearTimeout(t); run.stop(); };
  }, []);

  if (gone) return null;
  const translateX = fill.interpolate({ inputRange: [0, 1], outputRange: [-BAR_W, 0] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.wrap, { opacity: fade }]} accessibilityLabel="Wag & Tails is loading" accessible>
      <Image source={logo} style={styles.logo} resizeMode="contain" />
      <Text style={styles.word}>{'WAG & TAILS'}</Text>
      <Text style={styles.est}>EST. 2022</Text>
      <View style={styles.track}>
        <Animated.View style={[styles.bar, { transform: [{ translateX }] }]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center', zIndex: 1000, elevation: 1000 },
  // The logo artwork has empty space under it; the negative margin keeps the name close, as in the design.
  logo: { width: 200, height: 200, marginBottom: -28 },
  word: { fontFamily: 'PlusJakartaSans-ExtraBold', fontSize: 30, color: colors.white, letterSpacing: 0.3 },
  est: { fontFamily: 'Inter-SemiBold', fontSize: 11.5, color: 'rgba(255,255,255,0.6)', letterSpacing: 3, marginTop: 8 },
  track: { width: BAR_W, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', marginTop: 28 },
  bar: { width: BAR_W, height: 4, borderRadius: 2, backgroundColor: colors.marigold },
});
