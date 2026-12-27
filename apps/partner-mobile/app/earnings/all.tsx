import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { format } from 'date-fns';
import type { EarningsItem, EarningsJobsPage } from '@wag/shared-types';
import { peekCached, putCached, Skeleton, BottomSheet, Icon, inr } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useProfile } from '../../src/lib/profile';
import { goBack } from '../../src/lib/nav';
import { EarningsJobRow, JobBreakdownSheet, ymd } from '../../src/components/EarningsParts';

type Kind = 'all' | 'grooming' | 'walking';
const monthName = (m: string) => format(ymd(`${m}-01`), 'MMMM yyyy');

// Every job the partner has finished, newest first: filter by grooming or walking and by month.
export default function AllJobsScreen() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const modes = useProfile().data?.modes ?? [];
  const [kind, setKind] = useState<Kind>(params.kind === 'walking' ? 'walking' : params.kind === 'grooming' ? 'grooming' : 'all');
  const [month, setMonth] = useState<string | null>(null);
  const [meta, setMeta] = useState<EarningsJobsPage | null>(null);
  const [items, setItems] = useState<EarningsItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [monthSheet, setMonthSheet] = useState(false);
  const [open, setOpen] = useState<EarningsItem | null>(null);
  const [attempt, setAttempt] = useState(0);

  const fetchPage = useCallback((k: Kind, m: string | null, page: number) => {
    return wagApi.partner.getEarningsJobs({ ...(k === 'all' ? {} : { type: k }), ...(m ? { month: m } : {}), page });
  }, []);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    // A filter looked at before opens with what it had, and then updates.
    const key = `earnings:all:${kind}:${month ?? ''}`;
    const had = peekCached<EarningsJobsPage>(key) ?? null;
    setMeta(had);
    setItems(had?.items ?? []);
    fetchPage(kind, month, 1)
      .then((r) => { putCached(key, r); if (alive) { setMeta(r); setItems(r.items); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [kind, month, fetchPage, attempt]);

  const loadMore = async () => {
    if (!meta || more) return;
    setMore(true);
    try {
      const r = await fetchPage(kind, month, meta.page + 1);
      setMeta(r);
      setItems((cur) => [...cur, ...r.items]);
    } catch { /* the button stays, so the partner can tap again */ } finally { setMore(false); }
  };

  const pickKind = (k: Kind) => { setKind(k); setMonth(null); };
  const both = modes.includes('grooming') && modes.includes('walking');
  const monthOf = (i: EarningsItem) => (i.completedAt ? format(new Date(i.completedAt), 'yyyy-MM') : '');
  const groups: Array<{ month: string; items: EarningsItem[] }> = [];
  for (const it of items) {
    const m = monthOf(it);
    const last = groups[groups.length - 1];
    if (last && last.month === m) last.items.push(it); else groups.push({ month: m, items: [it] });
  }
  const line = (m: string) => meta?.months.find((x) => x.month === m);
  const noun = kind === 'walking' ? 'walks' : kind === 'grooming' ? 'grooming jobs' : 'jobs';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.top}>
        <TouchableOpacity style={styles.back} onPress={() => goBack('/(tabs)/earnings')} accessibilityLabel="Go back" accessibilityRole="button">
          <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={18} color={colors.textPrimary} /></View>
        </TouchableOpacity>
        <Text style={styles.topTitle}>All jobs</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>{meta?.since ? `Since you joined · ${format(ymd(meta.since), 'd MMM yyyy')}` : 'Since you joined'}</Text>
          <View style={styles.heroRow}>
            <Text style={styles.heroAmount}>{meta ? inr(meta.totalEarned) : '–'}</Text>
            <Text style={styles.heroJobs}>{meta ? `${meta.totalJobs} ${meta.totalJobs === 1 ? noun.replace(/s$/, '') : noun}` : ''}</Text>
          </View>
        </View>

        <View style={styles.filters}>
          {both && (['all', 'grooming', 'walking'] as Kind[]).map((k) => (
            <TouchableOpacity key={k} style={[styles.chip, kind === k && styles.chipOn]} onPress={() => pickKind(k)} accessibilityRole="button" accessibilityState={{ selected: kind === k }}>
              <Text style={[styles.chipText, kind === k && styles.chipOnText]}>{k === 'all' ? 'All' : k === 'grooming' ? 'Grooming' : 'Walking'}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={[styles.chip, styles.monthChip]} onPress={() => setMonthSheet(true)} accessibilityRole="button">
            <Text style={styles.chipText}>{month ? format(ymd(`${month}-01`), 'MMM yyyy') : 'All months'}</Text>
            <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chev" size={12} color={colors.textPrimary} /></View>
          </TouchableOpacity>
        </View>

        {failed && !meta ? (
          <TouchableOpacity style={styles.empty} onPress={() => setAttempt((a) => a + 1)} accessibilityRole="button">
            <Text style={styles.emptyText}>Could not load your jobs. Tap to try again.</Text>
          </TouchableOpacity>
        ) : !meta ? (
          <Skeleton kind="rows" what="your jobs" />
        ) : items.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyText}>No finished jobs here yet.</Text></View>
        ) : (
          <>
            {groups.map((g) => (
              <View key={g.month}>
                <View style={styles.monthHead}>
                  <Text style={styles.monthName}>{monthName(g.month)}</Text>
                  {line(g.month) && <Text style={styles.monthNote}>{line(g.month)!.jobs} {line(g.month)!.jobs === 1 ? 'job' : 'jobs'} · {inr(line(g.month)!.earned)}</Text>}
                </View>
                <View style={styles.listCard}>
                  {g.items.map((it, i) => <EarningsJobRow key={it.bookingId} item={it} first={i === 0} onPress={setOpen} />)}
                </View>
              </View>
            ))}
            {meta.hasMore && (
              <TouchableOpacity style={styles.more} onPress={loadMore} disabled={more} accessibilityRole="button">
                {more ? <ActivityIndicator color={colors.brandBrown} /> : <Text style={styles.moreText}>Load more</Text>}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      <BottomSheet visible={monthSheet} onDismiss={() => setMonthSheet(false)} snapPoints="50%">
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: spacing[5], paddingBottom: spacing[8] }}>
          <Text style={styles.sheetTitle}>Show jobs from</Text>
          {[{ month: null as string | null, label: 'All months', note: meta ? `${meta.totalJobs} total` : '' }, ...(meta?.months ?? []).map((m) => ({ month: m.month as string | null, label: monthName(m.month), note: `${m.jobs} · ${inr(m.earned)}` }))].map((o) => (
            <TouchableOpacity key={o.month ?? 'all'} style={styles.opt} onPress={() => { setMonth(o.month); setMonthSheet(false); }} accessibilityRole="button">
              <Text style={[styles.optText, month === o.month && { color: colors.brandBrown, fontWeight: '800' }]}>{o.label}</Text>
              <Text style={styles.optNote}>{o.note}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </BottomSheet>
      <JobBreakdownSheet item={open} onDismiss={() => setOpen(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[2] },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  hero: { backgroundColor: colors.brandBrown, borderRadius: 20, padding: spacing[4], marginTop: spacing[2] },
  heroLabel: { fontFamily: 'Inter', fontSize: 12.5, color: 'rgba(255,255,255,0.8)' },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  heroAmount: { fontFamily: 'Inter', fontSize: 32, fontWeight: '800', color: colors.white },
  heroJobs: { fontFamily: 'Inter', fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: spacing[3] },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.borderLight },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontFamily: 'Inter', fontSize: 13.5, fontWeight: '700', color: colors.textSecondary },
  chipOnText: { color: colors.white },
  monthChip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  monthHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: spacing[4], marginBottom: spacing[2], paddingHorizontal: 2 },
  monthName: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  monthNote: { fontFamily: 'Inter', fontSize: 12.5, fontWeight: '600', color: colors.textMuted },
  listCard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, overflow: 'hidden' },
  more: { alignItems: 'center', justifyContent: 'center', height: 48, marginTop: spacing[4] },
  moreText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.marigoldDark },
  empty: { alignItems: 'center', paddingTop: spacing[8] },
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  sheetTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  opt: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  optText: { fontFamily: 'Inter', fontSize: 15, color: colors.textPrimary },
  optNote: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted },
});
