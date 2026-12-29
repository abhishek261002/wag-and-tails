import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import type { CancellationPolicyText } from '@wag/api-client';
import { Bone, Bones, BottomSheet, CancelSheet as SharedCancelSheet, Icon, Loaded, TeamButtons, Verdict } from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';
import { wagApi } from '../lib/api';
import { peekCached, putCached } from '../lib/cached';
import { TextBone } from './TextBone';

/**
 * Everything about cancelling lives in these drawers, so the booking page itself stays clean:
 *  - CancelSheet: what it costs (or that it is free), the refund, a reason, then confirm.
 *  - TeamSheet: when the app cannot do it (partner on the way, too close to move), call or WhatsApp the team.
 *  - PolicySheet / PolicyLink: the full cancellation policy.
 * The amounts and the words come from the server (GET /bookings/:id/cancel-quote), the one place the rules live.
 */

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

/** The shared cancel drawer, with the policy link in it. */
export function CancelSheet(props: Omit<React.ComponentProps<typeof SharedCancelSheet>, 'policy'>) {
  return <SharedCancelSheet {...props} policy={<PolicyLink />} />;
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
  policyRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing[4] },
  policyLink: { fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: colors.brandBrown, textDecorationLine: 'underline' },
  policyHead: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing[2] },
  policyLine: { flexDirection: 'row', gap: spacing[2], marginBottom: spacing[1] },
  policyDot: { fontFamily: 'Inter', fontSize: 14, color: colors.brandBrown },
  policyText: { fontFamily: 'Inter', fontSize: 13.5, color: colors.textSecondary, flex: 1, lineHeight: 20 },
});
