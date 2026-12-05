import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, KeyboardAvoidingView, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Icon, AddressCard, AddressSheet, OrderSummaryCard, PaymentMethodCard, BillCard, CheckoutFooter,
  useCart, useCheckout, buildBill, type PaymentChoice,
} from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';
import { wagApi } from '../../src/lib/api';
import { cart as storeCart } from '../../src/store/cart';
import { StoreCoupons } from '../../src/components/StoreCoupons';
import { goBack, goTab, dismissFlow } from '../../src/lib/nav';
import { payWithProvider } from '../../src/lib/razorpay';
import { PolicySheet } from '../../src/components/CancelSheet';

export default function CheckoutScreen() {
  const { lines, count, saving, loading } = useCart(storeCart);
  const checkout = useCheckout({
    loadAddresses: async () => (await wagApi.client.get<any>('/users/me'))?.addresses ?? [],
    // The website's shop works out the prices, coupons, delivery and whether cash on delivery is offered.
    getQuote: (addressId, code) => wagApi.store.quote(addressId, code),
    lines,
    saving,
    onCouponDropped: (code, reason) => Alert.alert(`Coupon ${code} removed`, reason),
  });
  const { address, quote, coupon, quoteError, quoting, reloadAddresses } = checkout;

  const [chosenMethod, setMethod] = useState<PaymentChoice>('upi');
  const method: PaymentChoice = chosenMethod === 'cod' && quote && !quote.cod ? 'upi' : chosenMethod;
  const [picking, setPicking] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [cartFailed, setCartFailed] = useState(false);
  const scroll = useRef<ScrollView>(null);

  const loadCart = useCallback(() => {
    setCartFailed(false);
    storeCart.refresh().catch(() => setCartFailed(true));
  }, []);
  // Reload on every return, so a changed cart or a newly added address shows straight away.
  useFocusEffect(useCallback(() => {
    loadCart();
    reloadAddresses();
  }, [loadCart, reloadAddresses]));

  const bill = quote ? buildBill(lines, quote) : null;
  const waiting = !address ? 'Select a delivery address to see the total.' : saving ? 'Saving your cart…' : 'Working out your total…';

  const payForOrder = async (order: { id: string; orderNumber?: string }) => {
    const pay = await wagApi.payments.createStoreOrderPayment(order.id);
    const res = await payWithProvider({
      keyId: pay.keyId,
      providerOrderId: pay.providerOrderId,
      amountInr: Number(pay.payment.amount),
      description: `Order ${order.orderNumber ?? ''}`.trim(),
    });
    await wagApi.payments.confirm(pay.payment.id, { method: method === 'card' ? 'card' : 'upi', providerPaymentId: res.providerPaymentId, signature: res.signature });
  };

  const placeOrder = async () => {
    if (!address || !quote) return;
    setPlacing(true);
    try {
      const order = await wagApi.store.checkout(address.id, method, coupon ?? undefined, quote.woo ? Number(quote.total) : undefined);
      if (method !== 'cod') {
        try {
          await payForOrder(order);
        } catch {
          // The order stays open for a while; the order page has a "Pay now" button.
          Alert.alert('Payment not completed', 'Your order is saved. You can pay for it from the order page.');
        }
      }
      dismissFlow();
      router.push({ pathname: '/store/order/[id]', params: { id: order.id } } as any);
      // The order has emptied the cart on the server.
      storeCart.refresh().catch(() => {});
    } catch (err: any) {
      if (err?.statusCode === 409) {
        // The price or stock changed since the total was shown: show the new total, never charge a surprise.
        checkout.refreshQuote();
        loadCart();
        Alert.alert('Please check your order', err?.message ?? 'Something changed in your cart. The total has been updated.');
      } else {
        Alert.alert('Order failed', err?.message ?? 'Please try again');
      }
      setPlacing(false);
    }
  };

  const needsAddress = checkout.addresses !== null && !address;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack('/store/cart')} accessibilityLabel="Go back">
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Checkout</Text>
        <View style={{ width: 50 }} />
      </View>

      {lines.length === 0 ? (
        <View style={styles.empty}>
          {cartFailed ? (
            <TouchableOpacity onPress={loadCart} accessibilityRole="button"><Text style={styles.emptyText}>Could not load your cart. Tap to try again.</Text></TouchableOpacity>
          ) : loading || placing ? (
            <ActivityIndicator color={colors.brandBrown} />
          ) : (
            <>
              <Icon name="bag" size={44} color={colors.textDisabled} />
              <Text style={styles.emptyText}>Your cart is empty</Text>
              <TouchableOpacity onPress={() => goTab('/(tabs)/store')} accessibilityRole="button"><Text style={styles.link}>Browse products</Text></TouchableOpacity>
            </>
          )}
        </View>
      ) : (
        <>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <AddressCard
              address={address}
              loading={checkout.addresses === null && !checkout.addressesFailed}
              failed={checkout.addressesFailed}
              onPress={() => setPicking(true)}
              onRetry={reloadAddresses}
            />
            <OrderSummaryCard
              lines={lines}
              count={count}
              onEdit={() => goBack('/store/cart')}
              onOpen={(l) => router.push({ pathname: '/store/[id]', params: { id: l.productId } } as any)}
            />
            <StoreCoupons
              offers={checkout.offers}
              applied={coupon}
              appliedSaving={Number(quote?.discount ?? 0)}
              applying={checkout.applying}
              ready={!!quote}
              waiting={address ? waiting.replace('total', 'coupons') : 'Select a delivery address to see coupons.'}
              onApply={checkout.applyCoupon}
              onRemove={checkout.removeCoupon}
            />
            <PaymentMethodCard value={method} onChange={setMethod} codAvailable={quote?.cod !== false} />
            <BillCard bill={bill} waiting={waiting} error={quoteError} onRetry={checkout.refreshQuote} />
            <Text style={styles.policyNote}>
              You can cancel an order until it is dispatched.{' '}
              <Text style={styles.policyLink} onPress={() => setPolicyOpen(true)} accessibilityRole="link">Cancellation policy</Text>
            </Text>
          </ScrollView>

          <CheckoutFooter
            total={bill ? bill.toPay : null}
            error={quoteError}
            onViewBill={() => scroll.current?.scrollToEnd({ animated: true })}
            label={needsAddress ? 'Select address' : 'Place order'}
            onPress={needsAddress ? () => setPicking(true) : placeOrder}
            loading={placing || quoting}
            disabled={!needsAddress && !quote}
          />
        </>
      )}

      <PolicySheet visible={policyOpen} onClose={() => setPolicyOpen(false)} />
      <AddressSheet
        visible={picking}
        addresses={checkout.addresses ?? []}
        selectedId={address?.id ?? null}
        onDismiss={() => setPicking(false)}
        onSelect={(id) => { checkout.selectAddress(id); setPicking(false); }}
        onAddNew={() => { setPicking(false); router.push('/account/address-new' as any); }}
      />
    </KeyboardAvoidingView></SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[4], paddingBottom: spacing[8], gap: spacing[3] },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: spacing[16], gap: spacing[3] },
  emptyText: { fontFamily: 'Inter', fontSize: 16, color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing[5] },
  link: { fontFamily: 'Inter', fontSize: 15, color: colors.marigoldDark, fontWeight: '700' },
  policyNote: { fontFamily: 'Inter', fontSize: 12.5, color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing[3] },
  policyLink: { color: colors.brandBrown, fontWeight: '700', textDecorationLine: 'underline' },
});
