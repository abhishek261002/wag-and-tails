import React from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BottomSheet, Button, inr } from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';
import type { GroomingPackage } from '@wag/shared-types';
import { groupServices } from '../lib/serviceGroups';

interface Props {
  pkg: GroomingPackage | null;
  services: string[];
  /** "13 services included" */
  summary: string;
  visible: boolean;
  onClose: () => void;
  onChoose: () => void;
}

/** What a grooming package includes, by type of care, with the package choosable right there. */
export function PackageSheet({ pkg, services, summary, visible, onClose, onChoose }: Props) {
  const { height } = useWindowDimensions();
  if (!pkg) return null;
  const mrp = Number(pkg.mrp) > Number(pkg.price) ? Number(pkg.mrp) : null;
  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="auto">
      <View style={styles.head}>
        <Text style={styles.name} accessibilityRole="header">{pkg.name}</Text>
        <Text style={styles.summary}>{summary}</Text>
      </View>
      <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {groupServices(services).map((g) => (
          <View key={g.title} style={styles.group}>
            <Text style={styles.groupTitle}>{g.title}</Text>
            <View style={styles.items}>
              {g.items.map((item, i) => (
                <Text key={i} style={[styles.item, g.title === 'Extra charges' && styles.itemWide]}>{item}</Text>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.foot}>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{inr(Number(pkg.price))}</Text>
          {mrp !== null && <Text style={styles.mrp}>{inr(mrp)}</Text>}
        </View>
        <Button onPress={onChoose} style={styles.choose}>{`Choose ${pkg.name.replace(/\s+package$/i, '')}`}</Button>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: spacing[5], paddingBottom: spacing[4] },
  name: { fontFamily: 'Inter', fontSize: 21, fontWeight: '800', color: colors.textPrimary },
  summary: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textMuted, marginTop: 3 },
  body: { paddingHorizontal: spacing[5], paddingBottom: spacing[2] },
  group: { marginBottom: spacing[4] },
  groupTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.brandBrown, marginBottom: spacing[2] },
  items: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing[2] },
  item: { width: '50%', paddingRight: spacing[3], fontFamily: 'Inter', fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  itemWide: { width: '100%' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing[4], borderTopWidth: 1, borderTopColor: colors.borderLight, paddingHorizontal: spacing[5], paddingTop: spacing[4] },
  priceRow: { flexShrink: 0 },
  price: { fontFamily: 'Inter', fontSize: 21, fontWeight: '800', color: colors.brandBrown },
  mrp: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, textDecorationLine: 'line-through' },
  choose: { flex: 1 },
});
