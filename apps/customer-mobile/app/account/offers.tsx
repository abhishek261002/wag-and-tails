import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Clipboard } from 'react-native';
import { SafeAreaView } from '../../src/components/Screen';
import { colors, spacing, radii } from '@wag/design-tokens';
import { Icon, inr, BackArrow } from '@wag/ui-mobile';
import { wagApi } from '../../src/lib/api';
import { format } from 'date-fns';
import { goBack } from '../../src/lib/nav';
import { useRemembered } from '../../src/lib/cached';

export default function OffersScreen() {
  // null until the server answers, so a failed or slow request is never shown as "no offers".
  const [coupons, setCoupons] = useRemembered<any[]>('coupons');
  const [failed, setFailed] = useState(false);

  // The code just copied, so its button can say so for a moment.
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = (code: string) => {
    Clipboard.setString(code);
    setCopied(code);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };

  const load = useCallback(() => {
    setFailed(false);
    wagApi.client.get<any[]>('/coupons/active').then(setCoupons).catch(() => setFailed(true));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Offers & Coupons</Text>
        <View style={{ width: 50 }} />
      </View>

      <FlatList
        data={coupons ?? []}
        keyExtractor={(c) => c.id}
        extraData={copied}
        contentContainerStyle={styles.list}
        renderItem={({ item: coupon }) => (
          <View style={styles.couponCard}>
            <View style={styles.couponLeft}>
              <View style={styles.codeRow}>
                <Text style={styles.code} selectable>{coupon.code}</Text>
                <TouchableOpacity
                  style={[styles.copyBtn, copied === coupon.code && styles.copyBtnDone]}
                  onPress={() => copy(coupon.code)}
                  hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={copied === coupon.code ? `${coupon.code} copied` : `Copy code ${coupon.code}`}
                >
                  <Icon name={copied === coupon.code ? 'check' : 'copy'} size={13} color={copied === coupon.code ? colors.white : colors.brandBrown} />
                  <Text style={[styles.copyText, copied === coupon.code && styles.copyTextDone]}>{copied === coupon.code ? 'Copied' : 'Copy'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.description}>{coupon.description}</Text>
              <Text style={styles.validity}>
                {new Date(coupon.validUntil).getFullYear() >= 2099 ? 'No expiry' : `Valid till ${format(new Date(coupon.validUntil), 'd MMM yyyy')}`}
              </Text>
            </View>
            <View style={styles.couponRight}>
              <Text style={styles.discount}>
                {coupon.discountType === 'flat' ? `${inr(Number(coupon.discountValue))}` : `${Number(coupon.discountValue)}%`}
              </Text>
              <Text style={styles.discountLabel}>off</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          failed ? (
            <TouchableOpacity style={styles.empty} onPress={load} accessibilityRole="button">
              <Text style={styles.emptyText}>Could not load offers. Tap to try again.</Text>
            </TouchableOpacity>
          ) : coupons === null ? null : (
            <View style={styles.empty}>
              <Icon name="gift" size={44} color={colors.textDisabled} />
              <Text style={styles.emptyText}>No active offers right now</Text>
              <Text style={styles.emptySub}>Check back soon for exciting deals!</Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  list: { padding: spacing[5], gap: spacing[3] },
  couponCard: { flexDirection: 'row', backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1.5, borderColor: colors.marigold, borderStyle: 'dashed' },
  couponLeft: { flex: 1 },
  couponRight: { alignItems: 'center', justifyContent: 'center', paddingLeft: spacing[4] },
  code: { fontFamily: 'Inter', fontSize: 18, fontWeight: '800', color: colors.brandBrown, letterSpacing: 2 },
  codeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[3] },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing[3], height: 28, borderRadius: radii.full, borderWidth: 1, borderColor: colors.borderMedium, backgroundColor: colors.white },
  copyBtnDone: { backgroundColor: colors.success, borderColor: colors.success },
  copyText: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.brandBrown },
  copyTextDone: { color: colors.white },
  description: { fontFamily: 'Inter', fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  validity: { fontFamily: 'Inter', fontSize: 11, color: colors.textMuted, marginTop: spacing[2] },
  discount: { fontFamily: 'Inter', fontSize: 28, fontWeight: '800', color: colors.marigold },
  discountLabel: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  empty: { alignItems: 'center', paddingTop: spacing[16] },
  emptyText: { fontFamily: 'Inter', fontSize: 16, color: colors.textMuted, marginTop: spacing[3] },
  emptySub: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginTop: spacing[1] },
});
