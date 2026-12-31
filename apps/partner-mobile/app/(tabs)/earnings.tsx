import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { router } from 'expo-router';
import { format } from 'date-fns';
import type { EarningsItem, EarningsWeek, PartnerEarnings } from '@wag/shared-types';
import { SafeAreaView } from '@wag/ui-mobile';
import { Button, Card, Icon, inr, payoutStatusLabel, showToast, useCached, Loaded, Bones, Bone, ListState } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { useProfile } from '../../src/lib/profile';
import { payToText } from '../../src/lib/payTo';
import { DuesBanner } from '../../src/components/DuesBanner';
import { EarningsJobRow, JobBreakdownSheet, WeekBars, ymd } from '../../src/components/EarningsParts';
import { useModeStore } from '../../src/store/mode.store';

type Kind = 'grooming' | 'walking';

export default function EarningsScreen() {
  const storedMode = useModeStore((s) => s.mode);
  const profile = useProfile();
  const modes = profile.data?.modes ?? [];
  const rating = profile.data && profile.data.reviewCount > 0 ? profile.data.rating : null;
  const [kind, setKind] = useState<Kind | null>(null);
  const [offset, setOffset] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [open, setOpen] = useState<EarningsItem | null>(null);

  // Partners who do both grooming and walking get a tab for each; the others see only their own kind.
  const both = modes.includes('grooming') && modes.includes('walking');
  const shown: Kind = kind ?? (both ? storedMode : modes.includes('walking') && !modes.includes('grooming') ? 'walking' : 'grooming');

  // Asked again each time this tab is opened: a job may have been finished since.
  const money = useCached<PartnerEarnings>('earnings', () => wagApi.partner.getEarnings());
  const weekKey = profile.data || profile.failed ? `earnings:week:${shown}:${offset}` : null;
  const thisWeek = useCached<EarningsWeek>(weekKey, () => wagApi.partner.getEarningsWeek(offset, shown));
  const earnings = money.data;
  // Another week or side stays quiet: the last one is shown, a little dimmed, until the new one is here.
  const lastWeek = useRef<EarningsWeek | undefined>(undefined);
  if (thisWeek.data) lastWeek.current = thisWeek.data;
  const week = thisWeek.data ?? lastWeek.current;
  const weekLoading = !thisWeek.data;
  const failed = money.failed || thisWeek.failed;
  const load = useCallback(() => { money.refresh(); thisWeek.refresh(); profile.refresh(); }, [money.refresh, thisWeek.refresh, profile.refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickKind = (k: Kind) => { setKind(k); setOffset(0); };

  const handleRequestPayout = async () => {
    const pending = earnings?.pending ?? 0;
    if (pending <= 0) {
      Alert.alert('Nothing to withdraw', 'You have no pending earnings to request.');
      return;
    }
    let to: string | null;
    setRequesting(true);
    try { to = payToText(await wagApi.partner.getProfile()); }
    catch (err: any) { Alert.alert('Failed', err?.message ?? 'Please try again.'); return; }
    finally { setRequesting(false); }
    if (!to) {
      Alert.alert('Where should we send it?', 'Add your bank account or UPI ID first.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Add details', onPress: () => router.push('/account/pay-to' as any) },
      ]);
      return;
    }
    Alert.alert('Request Payout', `Request ${inr(pending)} payout to ${to}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Request',
        onPress: async () => {
          setRequesting(true);
          try {
            await wagApi.partner.requestPayout(pending);
            showToast('Payout requested. It takes 2-3 business days');
            load();
          } catch (err: any) {
            Alert.alert('Failed', err?.message ?? 'Please try again.');
          } finally {
            setRequesting(false);
          }
        },
      },
    ]);
  };

  const weekTitle = !week ? '' : week.offset === 0 ? 'This week' : week.offset === -1 ? 'Last week' : `Week of ${format(ymd(week.weekStart), 'd MMM')}`;
  const range = !week ? '' : `${format(ymd(week.weekStart), 'd MMM')} – ${format(ymd(week.weekEnd), 'd MMM yyyy')}`;
  const unit = shown === 'walking' ? 'walk' : 'job';
  const label = (n: number) => `${n} ${unit}${n === 1 ? '' : 's'}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Earnings</Text>

        {both && (
          <View style={styles.tabs}>
            {(['grooming', 'walking'] as Kind[]).map((k) => (
              <TouchableOpacity
                key={k}
                style={[styles.tab, shown === k && styles.tabOn]}
                onPress={() => pickKind(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: shown === k }}
              >
                <Text style={[styles.tabName, shown === k && styles.tabOnText]}>{k === 'grooming' ? 'Grooming' : 'Walking'}</Text>
                <Text style={[styles.tabAmount, shown === k && styles.tabOnText]}>{week ? inr(week.typeTotals[k]) : ' '}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Never show ₹0 for money that has not loaded: a partner would read it as lost earnings. */}
        <Loaded ready={!!earnings && !!week} placeholder={failed ? <ListState loading failed onRetry={load} what="your earnings" /> : <EarningsBones />}>
        {earnings && week && (
          <>
            <View style={[styles.hero, weekLoading && { opacity: 0.7 }]}>
              <View style={styles.heroTop}>
                <Text style={styles.heroLabel}>{weekTitle.toUpperCase()}</Text>
                <View style={styles.arrows}>
                  <TouchableOpacity
                    style={[styles.arrow, !week.hasEarlier && styles.arrowOff]}
                    disabled={!week.hasEarlier}
                    onPress={() => setOffset((o) => o - 1)}
                    accessibilityLabel="Earlier week"
                  >
                    <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="chev" size={14} color={colors.white} /></View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.arrow, offset >= 0 && styles.arrowOff]}
                    disabled={offset >= 0}
                    onPress={() => setOffset((o) => Math.min(0, o + 1))}
                    accessibilityLabel="Later week"
                  >
                    <Icon name="chev" size={14} color={colors.white} />
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.heroAmount}>{inr(week.total)}</Text>
              <Text style={styles.heroSub}>{range} · {label(week.jobCount)}</Text>
              <WeekBars days={week.days} />
            </View>

            <View style={styles.waiting}>
              <View style={styles.waitIcon}><Icon name="wallet" size={20} color={colors.success} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.waitTitle}>Waiting to be paid</Text>
                <Text style={styles.waitSub}>Online payments, after the visit</Text>
              </View>
              <Text style={styles.waitAmount}>{inr(earnings.pending)}</Text>
            </View>
            {earnings.pending > 0 && (
              <Button onPress={handleRequestPayout} loading={requesting} fullWidth style={{ marginTop: spacing[2] }}>
                {`Request ${inr(earnings.pending)} payout`}
              </Button>
            )}

            <View style={styles.stats}>
              {[
                [String(week.jobCount), shown === 'walking' ? 'WALKS' : 'JOBS'],
                [inr(Math.round(week.avgPerJob)), `AVG PER ${unit.toUpperCase()}`],
                [rating == null ? '–' : rating.toFixed(1), 'RATING'],
              ].map(([v, l], i) => (
                <View key={l} style={[styles.stat, i > 0 && styles.statLine]}>
                  <Text style={styles.statValue}>{v}</Text>
                  <Text style={styles.statLabel}>{l}</Text>
                </View>
              ))}
            </View>

            {/* Commission owed to the company for jobs paid directly to you */}
            <View style={{ marginTop: spacing[4] }}><DuesBanner variant="card" onChanged={load} /></View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{shown === 'walking' ? 'Walks' : 'Jobs'} {offset === 0 ? 'this week' : 'that week'}</Text>
              <Text style={styles.sectionNote}>{label(week.jobCount)}</Text>
            </View>
            {week.jobs.length === 0 ? (
              <View style={styles.emptyRow}><Text style={styles.emptyText}>Nothing finished this week yet.</Text></View>
            ) : (
              <View style={styles.listCard}>
                {week.jobs.map((j, i) => <EarningsJobRow key={j.bookingId} item={j} first={i === 0} onPress={setOpen} />)}
              </View>
            )}
            <TouchableOpacity style={styles.seeAll} onPress={() => router.push({ pathname: '/earnings/all', params: { kind: both ? shown : '' } } as any)} accessibilityRole="button">
              <Text style={styles.seeAllText}>See all {shown === 'walking' ? 'walks' : 'jobs'}</Text>
              <Icon name="chev" size={16} color={colors.brandBrown} />
            </TouchableOpacity>

            {(earnings.cancellationPay ?? []).length > 0 && (
              <>
                <Text style={[styles.sectionTitle, styles.gap]}>Cancellation pay</Text>
                {earnings.cancellationPay!.slice(0, 10).map((c) => (
                  <Card key={c.id} style={styles.payoutRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{({ unavailable: 'Customer was not at home', stopped: 'Work completed on a stopped job', walker_arrived: 'Walk cancelled at the door', walk_now: 'Walk cancelled late' } as Record<string, string>)[c.kind] ?? 'Customer cancelled late'}</Text>
                      <Text style={styles.rowSub}>{new Date(c.paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Text>
                    </View>
                    <Text style={styles.rowTitle}>+{inr(c.amount)}</Text>
                  </Card>
                ))}
              </>
            )}

            {(earnings.penalties ?? []).length > 0 && (
              <>
                <Text style={[styles.sectionTitle, styles.gap]}>Penalties</Text>
                {earnings.penalties!.slice(0, 10).map((p) => (
                  <Card key={p.id} style={styles.payoutRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>Gave a job back</Text>
                      <Text style={styles.rowSub}>{new Date(p.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Added to what you owe.</Text>
                    </View>
                    <Text style={[styles.rowTitle, { color: colors.error }]}>-{inr(p.amount)}</Text>
                  </Card>
                ))}
              </>
            )}

            <Text style={[styles.sectionTitle, styles.gap]}>Payouts</Text>
            {(earnings.payouts ?? []).length === 0 ? (
              <View style={styles.emptyRow}><Text style={styles.emptyText}>No payouts yet</Text></View>
            ) : (
              <View style={styles.listCard}>
                {earnings.payouts.map((p, i) => (
                  <View key={p.id} style={[styles.payRow, i > 0 && styles.payLine]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{inr(p.netAmount)}</Text>
                      <Text style={styles.rowSub}>{new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: statusColor(p.status) }]}>
                      <Text style={styles.statusText}>{payoutStatusLabel(p.status)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
            <Text style={styles.footnote}>Tap any job to see what the customer paid and how it was split.</Text>
          </>
        )}
        </Loaded>
      </ScrollView>
      <JobBreakdownSheet item={open} onDismiss={() => setOpen(null)} />
    </SafeAreaView>
  );
}

/** Grey shapes in the places of the week, the money waiting and the three numbers. */
const EarningsBones = () => (
  <Bones what="your earnings" style={{ gap: spacing[3] }}>
    <Bone w="100%" h={236} r={24} /><Bone w="100%" h={68} r={radii.xl} /><Bone w="100%" h={66} r={radii.xl} /><Bone w="100%" h={150} r={radii.lg} />
  </Bones>
);

function statusColor(status: string) {
  const map: Record<string, string> = {
    paid: colors.successLight,
    approved: colors.infoLight,
    pending: colors.warningLight,
    requested: colors.marigoldBg,
    failed: colors.errorLight,
  };
  return map[status] ?? colors.gray100;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing[5], paddingBottom: spacing[12] },
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[4] },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.biscuitLight, borderRadius: 16, padding: 5, marginBottom: spacing[3] },
  tab: { flex: 1, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.brandBrown },
  tabName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textMuted },
  tabAmount: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  tabOnText: { color: colors.white },

  hero: { backgroundColor: colors.brandBrown, borderRadius: 24, padding: spacing[4], paddingBottom: spacing[4] },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: { fontFamily: 'Inter', fontSize: 11, fontWeight: '700', letterSpacing: 1.2, color: '#E7C9AE' },
  arrows: { flexDirection: 'row', gap: 6 },
  arrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.35 },
  heroAmount: { fontFamily: 'Inter', fontSize: 42, fontWeight: '800', color: colors.white, marginTop: 2 },
  heroSub: { fontFamily: 'Inter', fontSize: 13, color: 'rgba(255,255,255,0.8)' },

  waiting: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, padding: 12, marginTop: spacing[3] },
  waitIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.successLight, alignItems: 'center', justifyContent: 'center' },
  waitTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  waitSub: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 1 },
  waitAmount: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },

  stats: { flexDirection: 'row', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, marginTop: spacing[3] },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  statLine: { borderLeftWidth: 1, borderLeftColor: colors.borderLight },
  statValue: { fontFamily: 'Inter', fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  statLabel: { fontFamily: 'Inter', fontSize: 10, fontWeight: '700', letterSpacing: 1, color: colors.textMuted, marginTop: 2 },

  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: spacing[2], marginBottom: spacing[3] },
  sectionTitle: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  sectionNote: { fontFamily: 'Inter', fontSize: 13, fontWeight: '600', color: colors.textMuted },
  gap: { marginTop: spacing[5], marginBottom: spacing[3] },
  listCard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, overflow: 'hidden' },
  seeAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderWidth: 1.5, borderColor: colors.brandBrown, borderRadius: 16, marginTop: spacing[3], backgroundColor: colors.white },
  seeAllText: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.brandBrown },
  payoutRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing[2], padding: spacing[4] },
  payRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: spacing[4] },
  payLine: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  rowTitle: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  rowSub: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, marginTop: 1 },
  statusBadge: { borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 4 },
  statusText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  empty: { alignItems: 'center', paddingTop: spacing[8] },
  emptyRow: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radii.xl, padding: spacing[5], alignItems: 'center' },
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted },
  footnote: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: spacing[4] },
});
