import React, { useCallback, useState } from 'react';
import { Animated, View, Text, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Icon, useFill } from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';

/** The step on screen last, so a new page carries the bar on from there instead of filling it again from nothing. */
let reached = 0;

/** Labelled progress bar for a booking: finished steps are ticked, the current one is highlighted. `step` starts at 1. */
export function StepBar({ steps, step }: { steps: string[]; step: number }) {
  const [advancing] = useState(() => step !== reached);
  useFocusEffect(useCallback(() => { reached = step; }, [step]));
  // After the page has slid in: the finished step turns brown while the next one fills.
  const fill = useFill(220, 340);
  return (
    <View style={styles.bar} accessible accessibilityLabel={`Step ${step} of ${steps.length}: ${steps[step - 1] ?? ''}`}>
      {steps.map((label, i) => {
        const done = i + 1 < step;
        const current = i + 1 === step;
        return (
          // A longer label gets a wider step (plus room for its tick), so "Pet & address" is not cut off on small phones.
          <View key={i} style={{ flexGrow: label.length + 3, flexBasis: 0 }}>
            <View style={[styles.line, done && styles.lineDone]}>
              {current && <Animated.View style={[styles.line, styles.lineCurrent, advancing && { transform: [{ scaleX: fill }] }]} />}
              {advancing && i + 2 === step && (
                <Animated.View style={[styles.line, styles.lineCurrent, { opacity: fill.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]} />
              )}
            </View>
            <View style={styles.labelRow}>
              {done && <Icon name="check" size={11} color={colors.brandBrown} />}
              <Text style={[styles.label, done && styles.labelDone, current && styles.labelCurrent]} numberOfLines={1}>{label}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 6, paddingHorizontal: spacing[5], paddingBottom: spacing[4] },
  line: { height: 4, borderRadius: 2, backgroundColor: colors.borderLight },
  lineDone: { backgroundColor: colors.brandBrown },
  lineCurrent: { backgroundColor: colors.marigold, transformOrigin: 'left' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, marginTop: 5 },
  label: { flexShrink: 1, fontFamily: 'Inter', fontSize: 11, fontWeight: '600', color: colors.textMuted },
  labelDone: { color: colors.brandBrown },
  labelCurrent: { color: colors.textPrimary, fontWeight: '800' },
});
