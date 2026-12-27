import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

export interface RowExit {
  leaving: string | null;
  slide: { from: number; by: number } | null;
  heights: Map<string, number>;
  /** Fades the row out, then takes it off the list (`remove`) while the rows under it slide up into its place. */
  leave: (id: string, index: number, remove: () => void) => Promise<void>;
}

/** For lists whose rows can be deleted. `gap` is the space between rows. Wrap every row, and a footer, in ExitRow. */
export function useRowExit(gap = 0): RowExit {
  const [leaving, setLeaving] = useState<string | null>(null);
  const [slide, setSlide] = useState<RowExit['slide']>(null);
  const heights = useRef(new Map<string, number>()).current;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const leave = useCallback(async (id: string, index: number, remove: () => void) => {
    const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    if (still || !alive.current) { remove(); return; }
    setLeaving(id);
    await new Promise((r) => setTimeout(r, 190));
    if (!alive.current) { remove(); return; }
    // All in one redraw: the row goes, and the rows below start where they already were.
    setLeaving(null);
    setSlide({ from: index, by: (heights.get(id) ?? 0) + gap });
    remove();
    setTimeout(() => { if (alive.current) setSlide(null); }, 320);
  }, [gap, heights]);

  return useMemo(() => ({ leaving, slide, heights, leave }), [leaving, slide, heights, leave]);
}

export function ExitRow({ exit, id, index, style, children }: { exit: RowExit; id: string; index: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [fade] = useState(() => new Animated.Value(1));
  const going = exit.leaving === id;
  useEffect(() => {
    if (!going) { fade.setValue(1); return; }
    Animated.timing(fade, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [going, fade]);

  // A new value each time, so the row is drawn at its old place in the very frame the list closes up.
  const by = exit.slide && index >= exit.slide.from ? exit.slide.by : 0;
  const y = useMemo(() => new Animated.Value(by), [exit.slide]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!by) return;
    const run = Animated.timing(y, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [y, by]);

  return (
    <Animated.View
      style={[style, { opacity: fade, transform: [{ translateY: y }] }]}
      onLayout={(e) => { exit.heights.set(id, e.nativeEvent.layout.height); }}
    >
      {children}
    </Animated.View>
  );
}
