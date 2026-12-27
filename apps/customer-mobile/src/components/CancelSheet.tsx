import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from 'react-native';
import type { CancelQuote, CancellationPolicyText } from '@wag/api-client';
import { Bone, Bones, BottomSheet, Button, Icon, Loaded, SUPPORT_CONTACT } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { peekCached, putCached } from '../lib/cached';
import { Chosen } from './OptionRow';
import { TextBone } from './TextBone';

/**
 * Everything about cancelling lives in these drawers, so the booking page itself stays clean:
 *  - CancelSheet: what it costs (or that it is free), the refund, a reason, then confirm.
 *  - TeamSheet: when the app cannot do it (partner on the way, too close to move), call or WhatsApp the team.
 *  - PolicySheet / PolicyLink: the full cancellation policy.
 * The amounts and the words come from the server (GET /bookings/:id/cancel-quote), the one place the rules live.
 */

type Tone = 'free' | 'charge' | 'team';
const TONES: Record<Tone, { bg: string; fg: string; icon: 'check' | 'alert' | 'info' }> = {
  free: { bg: colors.biscuitLighter, fg: colors.brandBrown, icon: 'check' },
  charge: { bg: colors.warningLight, fg: colors.warning, icon: 'alert' },
  team: { bg: colors.marigoldBg, fg: colors.marigoldDark, icon: 'info' },
};

function Verdict({ tone, headline, body }: { tone: Tone; headline: string; body: string }) {
  const t = TONES[tone];
  return (
    <View style={[styles.verdict, { backgroundColor: t.bg }]}>
      <View style={[styles.verdictIcon, { backgroundColor: t.fg }]}><Icon name={t.icon} size={14} color={colors.white} /></View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.verdictTitle, { color: t.fg }]}>{headline}</Text>
        <Text style={styles.verdictBody}>{body}</Text>
      </View>
    </View>
  );
}

/** The policy text, fetched once. */
export function usePolicy(active: boolean) {
  const [policy, setPolicy] = useState<CancellationPolicyText | null>(() => peekCached<CancellationPolicyText>('cancellation-policy') ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active || policy) return;
    let alive = true;
    setFailed(false);
    wagApi.bookings.cancellationPolicy().then((p) => { putCached('cancellation-policy', p); if (alive) setPolicy(p); }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [active, policy]);
  return { policy, failed };
}

export function PolicyBody({ policy, failed }: { policy: CancellationPolicyText | null; failed: boolean }) {
  if (failed) return <Text style={styles.policyText}>We could not load the policy. Please check your connection and try again.</Text>;
  return (
    <Loaded ready={!!policy} placeholder={<PolicyBones />}>
      {policy?.sections.map((s) => (
        <View key={s.title} style={{ marginTop: spacing[4] }}>
          <Text style={styles.policyHead}>{s.title}</Text>
          {s.lines.map((l) => (
            <View key={l} style={styles.policyLine}>
              <Text style={styles.policyDot}>•</Text>
              <Text style={styles.policyText}>{l}</Text>
            </View>
          ))}
        </View>
      ))}
    </Loaded>
  );
}

function PolicyBones() {
  return (
    <Bones what="the policy">
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ marginTop: spacing[4] }}>
          <TextBone style={styles.policyHead} w="50%" />
          <View style={{ gap: 8, marginTop: spacing[2] }}><Bone w="95%" h={12} /><Bone w="88%" h={12} /><Bone w="60%" h={12} /></View>
        </View>
      ))}
    </Bones>
  );
}

/** "Cancellation policy ›" inside a drawer: opens the full text right under the link. */
function PolicyLink() {
  const [open, setOpen] = useState(false);
  const { policy, failed } = usePolicy(open);
  return (
    <View>
      <TouchableOpacity onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel="Cancellation policy">
        <View style={styles.policyRow}>
          <Text style={styles.policyLink}>Cancellation policy</Text>
          <View style={{ transform: [{ rotate: open ? '-90deg' : '0deg' }] }}><Icon name="chev" size={13} color={colors.brandBrown} /></View>
        </View>
      </TouchableOpacity>
      {open && <PolicyBody policy={policy} failed={failed} />}
    </View>
  );
}

/** The policy as its own drawer, for the checkout screens. */
export function PolicySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { policy, failed } = usePolicy(visible);
  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="90%">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Cancellation policy</Text>
        <PolicyBody policy={policy} failed={failed} />
      </ScrollView>
    </BottomSheet>
  );
}

interface CancelSheetProps {
  visible: boolean;
  quote: CancelQuote | null;
  /** 'booking' or 'walk', for the title. */
  noun?: string;
  /** What is already known says only the team can cancel this: the drawer opens at that size from the start. */
  teamOnly?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

/** The cancel drawer: charge or free, refund, required reason, confirm. */
export function CancelSheet({ visible, quote: latest, noun = 'booking', teamOnly = false, onClose, onConfirm }: CancelSheetProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setReason(null); setBusy(false); } }, [visible]);

  // While the drawer slides away it keeps what it said, instead of going back to its placeholder.
  const kept = useRef(latest);
  if (visible) kept.current = latest;
  const quote = kept.current;
  // Its height is decided when it opens and stays, whatever the answer turns out to be.
  const short = useRef(teamOnly);
  const wasVisible = useRef(false);
  if (visible && !wasVisible.current) short.current = teamOnly;
  wasVisible.current = visible;
  // The app cannot cancel in this state: only the team can. The same drawer says so, so nothing closes and reopens.
  const team = quote ? !quote.canCancel : short.current;

  const tone: Tone = quote?.outcome === 'fee' ? 'charge' : 'free';
  const confirm = async () => {
    if (!reason) return;
    setBusy(true);
    try { await onConfirm(reason); } finally { setBusy(false); }
  };

  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints={short.current ? '70%' : '90%'}>
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>Cancel this {noun}?</Text>
          <Loaded ready={!!quote} placeholder={<QuoteBones team={team} />}>
          {quote && !quote.canCancel ? (
            <>
              <Verdict tone="team" headline={quote.headline} body={quote.body} />
              <PolicyLink />
            </>
          ) : quote ? (
            <>
              <Verdict tone={tone} headline={quote.headline} body={quote.body} />
              {quote.lines.length > 0 && (
                <View style={styles.bill}>
                  {quote.lines.map((l) => (
                    <View key={l.label} style={styles.billRow}>
                      <Text style={styles.billLabel}>{l.label}</Text>
                      <Text style={[styles.billValue, l.kind === 'fee' && { color: colors.error }, l.kind === 'back' && { color: colors.success, fontWeight: '800' }]}>{l.value}</Text>
                    </View>
                  ))}
                </View>
              )}
              {quote.notes.length > 0 && (
                <View style={{ marginTop: spacing[3], gap: spacing[2] }}>
                  {quote.notes.map((n) => (
                    <View key={n.text} style={styles.noteLine}>
                      <Icon name={n.ok ? 'check' : 'info'} size={14} color={n.ok ? colors.success : colors.textMuted} />
                      <Text style={styles.noteText}>{n.text}</Text>
                    </View>
                  ))}
                </View>
              )}
              {quote.refundNote && (
                <View style={styles.refundNote}>
                  <Icon name="clock" size={14} color={colors.marigoldDark} />
                  <Text style={styles.refundText}>{quote.refundNote}</Text>
                </View>
              )}
              <PolicyLink />
              <Text style={styles.ask}>Why are you cancelling? <Text style={{ color: colors.error }}>*</Text></Text>
              <View style={{ gap: spacing[2] }}>
                {quote.reasons.map((r) => {
                  const on = r === reason;
                  return (
                    <TouchableOpacity key={r} onPress={() => setReason(r)} style={[styles.reason, on && styles.reasonOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                      <View style={[styles.radio, on && styles.radioOn]}><Chosen on={on} style={styles.radioDot} /></View>
                      <Text style={[styles.reasonText, on && { fontWeight: '800' }]}>{r}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : null}
          </Loaded>
        </ScrollView>
        {team ? <TeamButtons /> : <View style={styles.footer}>
          <Button variant="outline" onPress={onClose} style={{ flex: 1 }}>Keep {noun}</Button>
          <Button variant="destructive" onPress={confirm} loading={busy} disabled={!quote || !reason} style={{ flex: 1.4 }}>Cancel {noun}</Button>
        </View>}
      </View>
    </BottomSheet>
  );
}

function TeamButtons() {
  return (
    <View style={styles.footerCol}>
      <Button fullWidth onPress={() => Linking.openURL(SUPPORT_CONTACT.phoneUrl)} leftIcon={<Icon name="phone" size={16} color={colors.white} />}>Call our team</Button>
      <Button variant="outline" fullWidth onPress={() => Linking.openURL(SUPPORT_CONTACT.whatsappUrl)} leftIcon={<Icon name="chat" size={16} color={colors.brandBrown} />} style={{ marginTop: spacing[2] }}>WhatsApp us</Button>
    </View>
  );
}

/** The drawer's layout while the server works out what cancelling costs. */
function QuoteBones({ team }: { team: boolean }) {
  return (
    <Bones what="the cancellation details">
      <View style={[styles.verdict, { backgroundColor: colors.biscuitLighter }]}>
        <Bone w={22} h={22} r={11} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}><TextBone style={styles.verdictTitle} w="60%" /><TextBone style={styles.verdictBody} w="95%" /><TextBone style={[styles.verdictBody, { marginTop: 0 }]} w="70%" /></View>
      </View>
      {!team && (
        <>
          <View style={styles.bill}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={styles.billRow}><TextBone style={styles.billLabel} w={110} /><TextBone style={styles.billValue} w={60} /></View>
            ))}
          </View>
          <View style={styles.policyRow}><TextBone style={styles.policyLink} w={130} /></View>
          <TextBone style={[styles.ask, { marginBottom: 0 }]} w={190} />
          <View style={{ gap: spacing[2], marginTop: spacing[3] }}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.reason}><Bone w={20} h={20} r={10} /><TextBone style={styles.reasonText} w={i % 2 ? '45%' : '60%'} /></View>
            ))}
          </View>
        </>
      )}
    </Bones>
  );
}

interface TeamSheetProps {
  visible: boolean;
  title: string;
  headline: string;
  body: string;
  onClose: () => void;
}

/** The app cannot do this one: call or message the team. */
export function TeamSheet({ visible, title, headline, body, onClose }: TeamSheetProps) {
  return (
    <BottomSheet visible={visible} onDismiss={onClose} snapPoints="70%">
      <View style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{title}</Text>
          <Verdict tone="team" headline={headline} body={body} />
          <PolicyLink />
        </ScrollView>
        <TeamButtons />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing[5], paddingBottom: spacing[6] },
  title: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[3] },
  verdict: { flexDirection: 'row', gap: spacing[3], borderRadius: radii.xl, padding: spacing[4] },
  verdictIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  verdictTitle: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800' },
  verdictBody: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginTop: 3 },
  bill: { backgroundColor: colors.white, borderRadius: radii.xl, paddingHorizontal: spacing[4], paddingVertical: spacing[2], borderWidth: 1, borderColor: colors.borderLight, marginTop: spacing[3] },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  billLabel: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, flex: 1 },
  billValue: { fontFamily: 'Inter', fontSize: 13, color: colors.textPrimary, fontWeight: '500' },
  noteLine: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  noteText: { fontFamily: 'Inter', fontSize: 13, color: colors.textSecondary, flex: 1 },
  refundNote: { flexDirection: 'row', gap: spacing[2], backgroundColor: colors.marigoldBg, borderRadius: radii.lg, padding: spacing[3], marginTop: spacing[3] },
  refundText: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textSecondary, flex: 1, lineHeight: 18 },
  policyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing[4] },
  policyLink: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.brandBrown, textDecorationLine: 'underline' },
  policyHead: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  policyLine: { flexDirection: 'row', gap: spacing[2], marginBottom: spacing[1] },
  policyDot: { fontFamily: 'Inter', fontSize: 14, color: colors.brandBrown },
  policyText: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textSecondary, flex: 1, lineHeight: 20 },
  ask: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.textPrimary, marginTop: spacing[5], marginBottom: spacing[3] },
  reason: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[3], borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderLight, backgroundColor: colors.white },
  reasonOn: { borderColor: colors.brandBrown, backgroundColor: colors.biscuitLighter },
  reasonText: { fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary, flex: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.borderMedium, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBrown },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBrown },
  footer: { flexDirection: 'row', gap: spacing[3], paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[6], borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.white },
  footerCol: { paddingHorizontal: spacing[5], paddingTop: spacing[3], paddingBottom: spacing[6], backgroundColor: colors.white },
});
