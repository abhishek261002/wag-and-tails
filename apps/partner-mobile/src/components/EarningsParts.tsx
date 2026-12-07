import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { format } from 'date-fns';
import type { EarningsItem } from '@wag/shared-types';
import { BottomSheet, Button, Icon, inr } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';

/** "Wed, 2 Dec" for a finished job. */
export const dayLabel = (iso: string | null) => (iso ? format(new Date(iso), 'EEE, d MMM') : '');
/** A YYYY-MM-DD date (India time, as the server sends it) as a local date. */
export const ymd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!); };

/** One finished job: what it was, when, and what the partner earned from it. Tap for the breakdown. */
export function EarningsJobRow({ item, first, onPress }: { item: EarningsItem; first?: boolean; onPress: (i: EarningsItem) => void }) {
  return (
    <TouchableOpacity
      style={[styles.row, !first && styles.rowLine]}
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${dayLabel(item.completedAt)}, you earned ${inr(item.yourShare)}. Tap for details`}
    >
      <View style={styles.rowIcon}><Icon name={item.type === 'walking' ? 'route' : 'scissors'} size={20} color={colors.brandBrown} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.rowSub}>{dayLabel(item.completedAt)}</Text>
      </View>
      <Text style={styles.rowAmount}>{inr(item.yourShare)}</Text>
    </TouchableOpacity>
  );
}

/** The seven-day bar chart. The best day is highlighted and labelled; days with no jobs show a thin line. */
export function WeekBars({ days, height = 118 }: { days: Array<{ amount: number; jobs: number }>; height?: number }) {
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const max = Math.max(0, ...days.map((d) => d.amount));
  const best = max > 0 ? days.findIndex((d) => d.amount === max) : -1;
  return (
    <View>
      <View style={[styles.bars, { height: height + 20 }]}>
        {days.map((d, i) => {
          const h = d.amount > 0 && max > 0 ? Math.max(14, Math.round((d.amount / max) * height)) : 4;
          return (
            <View key={i} style={styles.barCol} accessibilityLabel={`${names[i]}, ${d.amount > 0 ? inr(d.amount) : 'nothing earned'}`}>
              {i === best && <Text style={styles.barValue}>{Math.round(d.amount).toLocaleString('en-IN')}</Text>}
              <View style={[styles.bar, { height: h }, d.amount <= 0 ? styles.barEmpty : i === best ? styles.barBest : null]} />
            </View>
          );
        })}
      </View>
      <View style={styles.barNames}>{names.map((n) => <Text key={n} style={styles.barName}>{n}</Text>)}</View>
    </View>
  );
}

/** What the customer paid for a job and how it split: the one place the company's share is shown. */
export function JobBreakdownSheet({ item, onDismiss }: { item: EarningsItem | null; onDismiss: () => void }) {
  const cash = item?.paymentMethod === 'cash_after_service';
  return (
    <BottomSheet visible={!!item} onDismiss={onDismiss} snapPoints="auto">
      {item && (
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={[styles.rowIcon, { width: 44, height: 44 }]}><Icon name={item.type === 'walking' ? 'route' : 'scissors'} size={22} color={colors.brandBrown} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{item.title}</Text>
              <Text style={styles.rowSub}>{item.completedAt ? format(new Date(item.completedAt), 'EEE, d MMM · h:mm a') : ''}</Text>
            </View>
          </View>
          <View style={styles.table}>
            <View style={styles.tr}><Text style={styles.trLabel}>Customer paid</Text><Text style={styles.trValue}>{inr(item.total)}</Text></View>
            <View style={[styles.tr, styles.trLine]}><Text style={styles.trNote}>{cash ? 'Paid to you in cash' : 'Paid online'}</Text></View>
            {item.companyDiscount > 0 && (
              <View style={[styles.tr, styles.trLine]}><Text style={styles.trNote}>Includes {inr(item.companyDiscount)} discount, paid by Wag & Tails</Text></View>
            )}
            {item.partnerDiscount > 0 && (
              <View style={[styles.tr, styles.trLine]}><Text style={styles.trNote}>Includes {inr(item.partnerDiscount)} discount, paid by you</Text></View>
            )}
            <View style={[styles.tr, styles.trLine]}>
              <Text style={styles.trLabel}>{item.commissionPct != null ? `Wag & Tails (${item.commissionPct}%)` : 'Wag & Tails'}</Text>
              <Text style={styles.trValue}>{item.companyShare < 0 ? '+ ' : '− '}{inr(Math.abs(item.companyShare))}</Text>
            </View>
            <View style={[styles.tr, styles.trLine, styles.trTotal]}>
              <Text style={[styles.trLabel, styles.trTotalText]}>{item.commissionPct != null ? `You earned (${100 - item.commissionPct}%)` : 'You earned'}</Text>
              <Text style={[styles.trValue, styles.trTotalValue]}>{inr(item.yourShare)}</Text>
            </View>
          </View>
          <Text style={styles.sheetNote}>
            {cash ? "You kept this cash. The company's part is added to Commission to pay." : 'Your earnings from online payments reach you through payouts.'}
          </Text>
          <Button variant="outline" onPress={onDismiss} fullWidth style={{ marginTop: spacing[4] }}>Close</Button>
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: 12, paddingHorizontal: spacing[4], backgroundColor: colors.white },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  rowIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FBEFE6', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  rowSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  rowAmount: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary },

  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 14 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barValue: { fontFamily: 'Inter', fontSize: 11, fontWeight: '800', color: colors.white, marginBottom: 3 },
  bar: { width: '100%', borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.36)' },
  barBest: { backgroundColor: colors.marigold },
  barEmpty: { backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 2 },
  barNames: { flexDirection: 'row', gap: 8, marginTop: 8 },
  barName: { flex: 1, textAlign: 'center', fontFamily: 'Inter', fontSize: 11.5, fontWeight: '600', color: '#E7D2BC' },

  sheet: { paddingHorizontal: spacing[5], paddingBottom: spacing[6] },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginBottom: spacing[4] },
  sheetTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  table: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.lg, overflow: 'hidden' },
  tr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11, paddingHorizontal: spacing[4] },
  trLine: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  trLabel: { fontFamily: 'Inter', fontSize: 14.5, color: colors.textPrimary, flexShrink: 1 },
  trValue: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  trNote: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, flex: 1 },
  trTotal: { backgroundColor: '#F4FAF6' },
  trTotalText: { fontWeight: '800' },
  trTotalValue: { fontSize: 18, fontWeight: '800', color: colors.success },
  sheetNote: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: spacing[3], lineHeight: 18 },
});
