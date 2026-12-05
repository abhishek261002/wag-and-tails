import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { PartnerEarnings } from '@wag/shared-types';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Icon, type IconName, inr, payoutStatusLabel } from '@wag/ui-mobile';
import { colors, spacing, typography, radii } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { DuesBanner } from '../../src/components/DuesBanner';

export default function EarningsScreen() {
  const [earnings, setEarnings] = useState<PartnerEarnings | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    wagApi.partner.getEarnings().then(setEarnings).catch(() => setFailed(true));
  }, []);

  // Tab screens stay mounted, so reload each time this one is opened: a job may have been finished since.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleRequestPayout = async () => {
    if (!earnings?.pending || earnings.pending <= 0) {
      Alert.alert('Nothing to withdraw', 'You have no pending earnings to request.');
      return;
    }
    Alert.alert(
      'Request Payout',
      `Request ${inr(earnings.pending)} payout to your registered bank account?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Request',
          onPress: async () => {
            setRequesting(true);
            try {
              await wagApi.partner.requestPayout(earnings.pending);
              Alert.alert('Payout requested!', 'You\'ll receive payment within 2-3 business days.');
              load();
            } catch (err: any) {
              Alert.alert('Failed', err?.message ?? 'Please try again.');
            } finally {
              setRequesting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Earnings</Text>

        {/* Commission owed to the company for jobs paid directly to you */}
        <DuesBanner variant="card" onChanged={load} />

        {/* Never show ₹0 for money that has not loaded: a partner would read it as lost earnings. */}
        {!earnings ? (
          failed ? (
            <TouchableOpacity style={styles.empty} onPress={load} accessibilityRole="button">
              <Text style={styles.emptyText}>Could not load your earnings. Tap to try again.</Text>
            </TouchableOpacity>
          ) : (
            <ActivityIndicator style={{ marginTop: spacing[10] }} color={colors.brandBrown} />
          )
        ) : (
          <>

        {/* Split of everything completed, at each job's own ratio */}
        <Card style={styles.splitCard}>
          <Text style={styles.payoutTitle}>Collected from customers</Text>
          <Text style={styles.splitTotal}>{inr(earnings?.totalCollected ?? 0)}</Text>
          <View style={styles.splitRow}>
            <View style={styles.splitCol}>
              <Text style={styles.splitValue}>{inr(earnings?.yourShare ?? 0)}</Text>
              <Text style={styles.kpiLabel}>Your share</Text>
            </View>
            <View style={styles.splitDivider} />
            <View style={styles.splitCol}>
              <Text style={[styles.splitValue, { color: colors.textMuted }]}>{inr(earnings?.companyShare ?? 0)}</Text>
              <Text style={styles.kpiLabel}>Company share</Text>
            </View>
          </View>
          <Text style={styles.splitNote}>
            {earnings?.completedJobs ?? 0} jobs · {inr(earnings?.collectedInCash ?? 0)} paid to you directly, {inr(earnings?.collectedOnline ?? 0)} paid online
          </Text>
          {!!earnings?.discountsCovered && (
            <Text style={styles.splitNote}>
              Wag & Tails paid for {inr(earnings.discountsCovered)} of customer discounts. They come out of the company share, never yours.
            </Text>
          )}
        </Card>

        {/* Summary cards */}
        <View style={styles.kpiRow}>
          <KpiCard label="Paid out" value={`${inr(earnings?.total ?? 0)}`} icon="wallet" />
          <KpiCard label="Payout pending" value={`${inr(earnings?.pending ?? 0)}`} icon="clock" accent={colors.warning} />
        </View>

        <Card style={styles.payoutCard}>
          <Text style={styles.payoutTitle}>Company owes you (online payments)</Text>
          <Text style={styles.payoutAmount}>{inr(earnings?.pending ?? 0)}</Text>
          <Button
            onPress={handleRequestPayout}
            loading={requesting}
            fullWidth
            style={{ marginTop: spacing[4] }}
          >
            Request Payout
          </Button>
        </Card>

        {(earnings?.recent ?? []).length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Recent jobs</Text>
            {earnings!.recent.slice(0, 10).map((j) => (
              <Card key={j.bookingId} style={styles.payoutRow}>
                <View style={styles.payoutLeft}>
                  <Text style={styles.payoutNet}>{j.petName} · {inr(j.total)}</Text>
                  <Text style={styles.payoutDate}>
                    {j.paymentMethod === 'cash_after_service' ? 'Paid to you' : 'Paid online'}
                    {j.discountAmount - (j.partnerFundedAmount ?? 0) > 0 ? ` · ${inr(j.discountAmount - (j.partnerFundedAmount ?? 0))} discount, paid by Wag & Tails` : ''}
                    {(j.partnerFundedAmount ?? 0) > 0 ? ` · ${inr(j.partnerFundedAmount ?? 0)} discount, paid by you` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.payoutNet}>{j.yourShare == null ? '—' : inr(j.yourShare)}</Text>
                  <Text style={styles.payoutDate}>{j.commissionPct != null ? `${100 - j.commissionPct}% yours` : ''}</Text>
                </View>
              </Card>
            ))}
          </>
        )}

        {(earnings?.cancellationPay ?? []).length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Cancellation pay</Text>
            {earnings!.cancellationPay!.slice(0, 10).map((c) => (
              <Card key={c.id} style={styles.payoutRow}>
                <View style={styles.payoutLeft}>
                  <Text style={styles.payoutNet}>{({ unavailable: 'Customer was not at home', stopped: 'Work completed on a stopped job', walker_arrived: 'Walk cancelled at the door', walk_now: 'Walk cancelled late' } as Record<string, string>)[c.kind] ?? 'Customer cancelled late'}</Text>
                  <Text style={styles.payoutDate}>{new Date(c.paidAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</Text>
                </View>
                <Text style={styles.payoutNet}>+{inr(c.amount)}</Text>
              </Card>
            ))}
          </>
        )}

        {(earnings?.penalties ?? []).length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Penalties</Text>
            {earnings!.penalties!.slice(0, 10).map((p) => (
              <Card key={p.id} style={styles.payoutRow}>
                <View style={styles.payoutLeft}>
                  <Text style={styles.payoutNet}>Gave a job back</Text>
                  <Text style={styles.payoutDate}>{new Date(p.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Added to what you owe.</Text>
                </View>
                <Text style={[styles.payoutNet, { color: colors.error }]}>-{inr(p.amount)}</Text>
              </Card>
            ))}
          </>
        )}

        {/* Recent payouts */}
        <Text style={styles.sectionTitle}>Recent Payouts</Text>
        {(earnings?.payouts ?? []).length === 0 ? (
          <View style={styles.empty}>
            <Icon name="wallet" size={32} color={colors.textDisabled} />
            <Text style={styles.emptyText}>No payouts yet</Text>
          </View>
        ) : (
          earnings.payouts.map((p) => (
            <Card key={p.id} style={styles.payoutRow}>
              <View style={styles.payoutLeft}>
                <Text style={styles.payoutNet}>{inr(p.netAmount)}</Text>
                <Text style={styles.payoutDate}>
                  {new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: statusColor(p.status) }]}>
                <Text style={styles.statusText}>{payoutStatusLabel(p.status)}</Text>
              </View>
            </Card>
          ))
        )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function KpiCard({ label, value, icon, accent }: { label: string; value: string; icon: IconName; accent?: string }) {
  return (
    <View style={[styles.kpiCard, accent ? { borderColor: accent } : {}]}>
      <View style={{ marginBottom: spacing[2] }}><Icon name={icon} size={26} color={accent ?? colors.brandBrown} /></View>
      <Text style={[styles.kpiValue, accent ? { color: accent } : {}]}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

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
  title: { fontFamily: 'Inter', fontSize: 26, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[5] },
  kpiRow: { flexDirection: 'row', gap: spacing[3], marginBottom: spacing[4] },
  kpiCard: { flex: 1, backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight, alignItems: 'center' },
  kpiValue: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.brandBrown },
  kpiLabel: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  splitCard: { marginBottom: spacing[4], alignItems: 'center', padding: spacing[5] },
  splitTotal: { fontFamily: 'Inter', fontSize: 34, fontWeight: '800', color: colors.textPrimary },
  splitRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing[4], alignSelf: 'stretch' },
  splitCol: { flex: 1, alignItems: 'center' },
  splitDivider: { width: 1, height: 36, backgroundColor: colors.borderLight },
  splitValue: { fontFamily: 'Inter', fontSize: 22, fontWeight: '800', color: colors.brandBrown },
  splitNote: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: spacing[3], textAlign: 'center' },
  payoutCard: { marginBottom: spacing[5], alignItems: 'center', padding: spacing[6] },
  payoutTitle: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginBottom: spacing[2] },
  payoutAmount: { fontFamily: 'Inter', fontSize: 40, fontWeight: '800', color: colors.brandBrown },
  sectionTitle: { fontFamily: 'Inter', fontSize: 16, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[2], padding: spacing[4] },
  payoutLeft: {},
  payoutNet: { fontFamily: 'Inter', fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  payoutDate: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  statusBadge: { borderRadius: radii.full, paddingHorizontal: spacing[3], paddingVertical: 4 },
  statusText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  empty: { alignItems: 'center', paddingTop: spacing[8] },
  emptyText: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted, marginTop: spacing[2] },
});
