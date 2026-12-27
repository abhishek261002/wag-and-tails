import type { ApiClient } from './client.js';

export interface PayerDetails {
  contact: string;
  email: string;
  name: string;
}

export interface PaymentOrder {
  payment: { id: string; status: string; amount: number };
  providerOrderId: string;
  /** The signed-in person, for the payment window. Missing from older servers. */
  payer?: PayerDetails;
  /** Provider public key for the checkout SDK; null with the development mock provider. */
  keyId: string | null;
}

export class PaymentsApi {
  constructor(private client: ApiClient) {}

  // The amount is always taken from the booking on the server.
  createOrder(bookingId: string): Promise<PaymentOrder> {
    return this.client.post('/payments/orders', { bookingId });
  }

  /** Online payment for a store order (customers and partners). The amount is the order's total on the server. */
  createStoreOrderPayment(orderId: string): Promise<PaymentOrder> {
    return this.client.post('/payments/orders', { orderId });
  }

  confirm(
    paymentId: string,
    data: { method: 'upi' | 'card' | 'wallet'; providerPaymentId?: string; signature?: string }
  ): Promise<{ id: string; status: string }> {
    return this.client.patch(`/payments/${paymentId}/confirm`, data);
  }

  // Pay-after-service: nothing is charged; the booking is confirmed and offered to partners.
  payAfterService(bookingId: string): Promise<{ id: string; status: string }> {
    return this.client.post(`/payments/bookings/${bookingId}/pay-after-service`);
  }
}
