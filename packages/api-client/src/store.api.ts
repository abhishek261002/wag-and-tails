import type { CancelQuote } from './bookings.api';
import type { ApiClient } from './client.js';
import type { Product, ProductVariant, Cart, StoreOrder } from '@wag/shared-types';
import type { PaginatedResponse } from './bookings.api.js';

export interface ProductFilters {
  categoryId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  /** "dog" or "cat": products for that pet. */
  tag?: 'dog' | 'cat';
  /** Comma-separated product ids. */
  ids?: string;
  /** "xs" … "xxl": products with this size in stock. */
  size?: string;
  /** 1: sets and combos only. */
  combo?: 1;
  /** 1: only the Bestsellers. */
  best?: 1;
}

/** What the store can be filtered by, with how many products each choice has. */
export interface StoreFilterChoices {
  pets: { key: 'dog' | 'cat'; label: string; count: number }[];
  sizes: { key: string; label: string; count: number }[];
  combos: { count: number; imageUrl: string | null };
}

/** A coupon listed at checkout: website coupons ticked "Show in app". */
export interface StoreCouponOffer {
  code: string;
  /** 'percent' of the order, 'flat' amount off the order, or an amount off each eligible 'item'. */
  discountType: 'percent' | 'flat' | 'item';
  discountValue: number;
  maxDiscount: number | null;
  minOrderValue: number | null;
  freeShipping: boolean;
  description: string;
  eligible: boolean;
  /** Why it cannot be used yet; empty when it can. */
  reason: string;
  /** How much more must be added to reach the minimum order. */
  shortBy: number;
  /** What it saves on this cart now. */
  discount: number;
}

/** What the cart costs now, as the website's shop works it out. */
export interface StoreQuote {
  subtotal: number;
  discount: number;
  shipping: number;
  shippingMethod?: string;
  tax: number;
  total: number;
  coupons: string[];
  couponError: string;
  /** Cash on delivery is offered. */
  cod: boolean;
  /** The prices come from the website's shop (the app's own coupon list does not apply). */
  woo: boolean;
  /** Always empty for partners; missing from servers that do not list coupons yet. */
  offers?: StoreCouponOffer[];
}

export class StoreApi {
  constructor(private client: ApiClient) {}

  listCategories() {
    return this.client.get<{ id: string; name: string; slug: string; imageUrl: string | null }[]>(
      '/store/categories'
    );
  }

  listProducts(filters?: ProductFilters): Promise<PaginatedResponse<Product>> {
    return this.client.get('/store/products', { params: filters });
  }

  /** Pets, sizes and combos to filter by. Missing from servers that do not have the filters yet (404). */
  getFilters(): Promise<StoreFilterChoices> {
    return this.client.get('/store/filters');
  }

  /** The Bestsellers shelf: the products ticked "Bestseller in app", or the top sellers when none is ticked. */
  getBestsellers(limit = 8): Promise<{ data: Product[]; source: 'chosen' | 'sales' }> {
    return this.client.get('/store/bestsellers', { params: { limit } });
  }

  getProduct(productId: string): Promise<Product & { variants: ProductVariant[] }> {
    return this.client.get(`/store/products/${productId}`);
  }

  getCart(): Promise<Cart> {
    return this.client.get('/store/cart');
  }

  addToCart(productId: string, quantity: number, variantId?: string): Promise<Cart> {
    return this.client.post('/store/cart/items', { productId, variantId, quantity });
  }

  updateCartItem(cartItemId: string, quantity: number): Promise<Cart> {
    return this.client.patch(`/store/cart/items/${cartItemId}`, { quantity });
  }

  removeCartItem(cartItemId: string): Promise<Cart> {
    return this.client.delete(`/store/cart/items/${cartItemId}`);
  }

  applyCoupon(code: string): Promise<Cart> {
    return this.client.post('/store/cart/coupon', { couponCode: code });
  }

  quote(addressId?: string, couponCode?: string): Promise<StoreQuote> {
    return this.client.post('/store/quote', { addressId, couponCode });
  }

  /** `expectedTotal` is the total the customer saw; if the price changed meanwhile the order is refused (409). */
  checkout(addressId: string, paymentMethod: string, couponCode?: string, expectedTotal?: number): Promise<StoreOrder> {
    return this.client.post('/store/orders', { addressId, paymentMethod, couponCode, expectedTotal });
  }

  listOrders(): Promise<StoreOrder[]> {
    return this.client.get('/store/orders');
  }

  /** What cancelling this order would do (same shape as a booking's cancel quote). */
  cancelOrderQuote(orderId: string): Promise<CancelQuote> {
    return this.client.get(`/store/orders/${orderId}/cancel-quote`);
  }

  /** Cancel a whole order until it is dispatched. A paid order's refund waits for the team's approval. */
  cancelOrder(orderId: string, reason: string): Promise<{ cancelled: true; refund: number; needsApproval: boolean; timing: string | null }> {
    return this.client.post(`/store/orders/${orderId}/cancel`, { reason });
  }

  getOrder(orderId: string): Promise<StoreOrder> {
    return this.client.get(`/store/orders/${orderId}`);
  }
}
