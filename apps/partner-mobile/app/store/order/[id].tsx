import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Linking } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from '@wag/ui-mobile';
import { useCached, Badge, Button, Icon, PageState, inr, orderStatusLabel, BackArrow } from '@wag/ui-mobile';
import { colors, spacing, radii } from '@wag/design-tokens';
import { wagApi } from '../../../src/lib/api';
import { format } from 'date-fns';
import { goBack } from '../../../src/lib/nav';
import { isUncertain, isUnconfirmed, payForStoreOrder } from '../../../src/lib/payAgain';

export default function PartnerOrderDetailScreen() {
  const { id: orderId } = useLocalSearchParams<{ id: string }>();
  // The status is worked in the shop (WooCommerce): asked again now and then while the page is open.
  const { data, failed, refresh: load } = useCached<any>(orderId ? `order:${orderId}` : null, () => wagApi.store.getOrder(orderId!), { pollMs: 60_000 });
  const order = data ?? null;
  const [paying, setPaying] = useState(false);
  // Paid already, but the server has not confirmed it: offer to check again, never to pay again.
  const [checking, setChecking] = useState(false);
  useEffect(() => { if (orderId) isUnconfirmed(`order:${orderId}`).then(setChecking); }, [orderId, data]);

  const unpaid = !!order && order.paymentMethod !== 'cod' && order.paymentStatus !== 'paid' && !['cancelled', 'refunded'].includes(order.status);
  const payNow = async () => {
    setPaying(true);
    try {
      await payForStoreOrder(order);
      load();
    } catch (err: any) {
      setChecking(isUncertain(err));
      Alert.alert(isUncertain(err) ? 'Still checking' : 'Payment not completed', err?.message ?? 'Please try again.');
    } finally {
      setPaying(false);
    }
  };

  const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'error' | 'info'> = {
    placed: 'info', packed: 'warning', out_for_delivery: 'warning',
    delivered: 'success', cancelled: 'error', refunded: 'error',
  };

  const STATUS_STEPS = ['placed', 'packed', 'out_for_delivery', 'delivered'];

  if (!order) {
    return <PageState failed={failed} onRetry={load} onBack={() => goBack()} what="this order" />;
  }

  const stepIndex = STATUS_STEPS.indexOf(order.status);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back">
          <BackArrow />
        </TouchableOpacity>
        <Text style={styles.title}>Order Details</Text>
        <View style={{ width: 50 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.statusHeader}>
          <Text style={styles.orderNum}>#{order.orderNumber}</Text>
          <Badge variant={STATUS_VARIANT[order.status] ?? 'info'} label={orderStatusLabel(order.status)} />
        </View>
        {unpaid && (
          <View style={{ backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], marginBottom: spacing[3], borderWidth: 1, borderColor: colors.borderLight }}>
            <Text style={{ fontFamily: 'Inter', color: colors.textPrimary, marginBottom: spacing[2] }}>{checking ? "Your payment was made, but we could not confirm it yet. Please don't pay again." : 'Payment pending. Your items are kept for you for a short while. Pay to confirm the order.'}</Text>
            <TouchableOpacity onPress={payNow} disabled={paying} accessibilityRole="button" style={{ backgroundColor: colors.brandBrown, borderRadius: radii.lg, paddingVertical: spacing[3], alignItems: 'center' }}>
              <Text style={{ color: colors.white, fontFamily: 'Inter', fontWeight: '600' }}>{checking ? (paying ? 'Checking…' : 'Check again') : paying ? 'Opening payment…' : `Pay ${inr(Number(order.total))} now`}</Text>
            </TouchableOpacity>
          </View>
        )}
        <Text style={styles.orderDate}>Placed {format(new Date(order.createdAt), 'EEE, d MMM yyyy · h:mm a')}</Text>

        {!['cancelled', 'refunded'].includes(order.status) && (
          <View style={styles.tracker}>
            {STATUS_STEPS.map((step, i) => (
              <View key={step} style={styles.trackerStep}>
                <View style={[styles.trackerDot, i <= stepIndex && styles.trackerDotActive]} />
                <Text style={[styles.trackerLabel, i <= stepIndex && styles.trackerLabelActive]}>
                  {orderStatusLabel(step)}
                </Text>
                {i < STATUS_STEPS.length - 1 && (
                  <View style={[styles.trackerLine, i < stepIndex && styles.trackerLineActive]} />
                )}
              </View>
            ))}
          </View>
        )}

        <SectionTitle title="Items" />
        <View style={styles.itemsCard}>
          {order.items?.map((item: any) => (
            <View key={item.id} style={styles.item}>
              <View style={styles.itemImg}><Icon name="bag" size={20} color={colors.textDisabled} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{item.productName}</Text>
                {item.variantName && !String(item.productName ?? '').toLowerCase().includes(String(item.variantName).toLowerCase()) && <Text style={styles.itemVariant}>{item.variantName}</Text>}
                <Text style={styles.itemQty}>Qty: {item.quantity}</Text>
              </View>
              <Text style={styles.itemPrice}>{inr(Number(item.totalPrice))}</Text>
            </View>
          ))}
        </View>

        <SectionTitle title="Delivery Address" />
        <View style={styles.card}>
          <Text style={styles.addrText}>{order.addressLine}</Text>
        </View>

        {order.trackingNumber && (
          <>
            <SectionTitle title="Tracking" />
            <View style={styles.card}>
              {!!order.courier && <Text style={styles.addrText}>{order.courier}</Text>}
              <Text style={styles.tracking} selectable>{order.trackingNumber}</Text>
              {!!order.trackingUrl && (
                <Button variant="outline" size="sm" style={{ marginTop: spacing[3] }} onPress={() => { Linking.openURL(order.trackingUrl).catch(() => Alert.alert('Could not open the page', 'Please try again.')); }}>Track parcel</Button>
              )}
            </View>
          </>
        )}

        <SectionTitle title="Payment" />
        <View style={styles.card}>
          <PriceRow label="Subtotal" value={`${inr(Number(order.subtotal))}`} />
          {Number(order.discount) > 0 && (
            <PriceRow label="Discount" value={`-${inr(Number(order.discount))}`} accent={colors.success} />
          )}
          <PriceRow label="Shipping" value={Number(order.shippingFee) === 0 ? 'Free' : `${inr(Number(order.shippingFee))}`} />
          <PriceRow label="Total" value={`${inr(Number(order.total))}`} bold />
          <PriceRow label="Payment" value={order.paymentMethod === 'cod' ? 'Cash on delivery' : order.paymentStatus === 'paid' ? 'Paid online' : 'Awaiting payment'} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

function PriceRow({ label, value, bold, accent }: { label: string; value: string; bold?: boolean; accent?: string }) {
  return (
    <View style={styles.priceRow}>
      <Text style={styles.priceLabel}>{label}</Text>
      <Text style={[styles.priceValue, bold && styles.priceBold, accent ? { color: accent } : {}]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing[1] },
  orderNum: { fontFamily: 'Inter', fontSize: 20, fontWeight: '800', color: colors.textPrimary },
  orderDate: { fontFamily: 'Inter', fontSize: 13, color: colors.textMuted, marginBottom: spacing[5] },
  tracker: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing[5] },
  trackerStep: { flex: 1, alignItems: 'center', position: 'relative' },
  trackerDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.borderMedium, marginBottom: 6 },
  trackerDotActive: { backgroundColor: colors.success },
  trackerLabel: { fontFamily: 'Inter', fontSize: 10, color: colors.textMuted, textAlign: 'center' },
  trackerLabelActive: { color: colors.success, fontWeight: '700' },
  trackerLine: { position: 'absolute', top: 7, left: '50%', right: '-50%', height: 2, backgroundColor: colors.borderLight },
  trackerLineActive: { backgroundColor: colors.success },
  sectionTitle: { fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginTop: spacing[4], marginBottom: spacing[2] },
  itemsCard: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight, gap: spacing[3] },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  itemImg: { width: 48, height: 48, borderRadius: radii.md, backgroundColor: colors.biscuitLight, alignItems: 'center', justifyContent: 'center' },
  itemName: { fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  itemVariant: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  itemQty: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted },
  itemPrice: { fontFamily: 'Inter', fontSize: 14, fontWeight: '800', color: colors.success },
  card: { backgroundColor: colors.white, borderRadius: radii.xl, padding: spacing[4], borderWidth: 1, borderColor: colors.borderLight },
  addrText: { fontFamily: 'Inter', fontSize: 14, color: colors.textPrimary },
  tracking: { fontFamily: 'Inter', fontSize: 15, fontWeight: '700', color: colors.brandBrown },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing[1] },
  priceLabel: { fontFamily: 'Inter', fontSize: 14, color: colors.textMuted },
  priceValue: { fontFamily: 'Inter', fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  priceBold: { fontWeight: '800', fontSize: 16, color: colors.success },
});
