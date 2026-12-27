import React, { useRef } from 'react';
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Icon, Pop, Press, type IconName } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';

interface Props {
  icon: IconName;
  title: string;
  detail: string;
  selected?: boolean;
  /** Without it the row is information only: no radio, nothing to press. */
  onPress?: () => void;
}

/** The mark of a choice (a dot, a tick). It pops when it is chosen; one that was chosen before the page opened is just there. */
export function Chosen({ on, style, children }: { on: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const touched = useRef(false);
  if (!on) { touched.current = true; return null; }
  return touched.current ? <Pop style={style}>{children}</Pop> : <View style={style}>{children}</View>;
}

/** One choice in a list of choices, in the same style as the payment options at store checkout. */
export function OptionRow({ icon, title, detail, selected = false, onPress }: Props) {
  const body = (
    <>
      <View style={styles.bubble}><Icon name={icon} size={18} color={colors.brandBrown} /></View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Press
      style={[styles.row, selected && styles.rowOn]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      {body}
      <View style={[styles.radio, selected && styles.radioOn]}><Chosen on={selected} style={styles.radioDot} /></View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], borderWidth: 1.5, borderColor: colors.borderLight, borderRadius: radii.lg, padding: spacing[3], backgroundColor: colors.white },
  rowOn: { borderColor: colors.brandBrown, backgroundColor: colors.canvas },
  bubble: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  title: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  detail: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
});
