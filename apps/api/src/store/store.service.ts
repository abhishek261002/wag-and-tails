import { addressText } from '../common/address-text.js';
import type { Prisma } from '@prisma/client';
import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { WpStoreService } from '../wp/wp-store.service.js';
import { PET_SIZES, comboWhere, petWhere, searchWhere, sizeWhere } from './store-filters.js';
import { offerFromAppCoupon, type StoreCouponOffer } from './coupon-offers.js';
import { oneAtATime, REPEAT_MS } from '../common/one-at-a-time.js';

// When the website is connected (WP_CONNECTOR_*), the store is the website's WooCommerce shop: the products here are
// a copy of it (wp-store.service), and quotes, coupons and orders are made by WooCommerce. Without the connection the
// old app-only store below still works (development).

// Cheapest size first, in a fixed order: the price on a product card is its cheapest size, and that is the size the
// app picks by default. Sizes at one price keep the website's order.
const SIZE_ORDER = [{ retailPrice: 'asc' as const }, { wcId: 'asc' as const }, { name: 'asc' as const }];

@Injectable()
export class StoreService {
  constructor(
    private prisma: PrismaService,
    private couponsService: CouponsService,
    private wpStore: WpStoreService
  ) {}

  /** The address used for a quote when the customer has not picked one yet (their default, else the newest). */
  private async defaultAddress(userId: string) {
    const a = await this.prisma.address.findFirst({ where: { userId, isActive: true }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
    if (!a) throw new BadRequestException('Add a delivery address first.');
    return a.id;
  }

  /** Totals for the checkout screen: WooCommerce's prices, coupon, shipping and whether cash on delivery is offered. */
  async quote(userId: string, role: string, addressId?: string, couponCode?: string) {
    if (!this.wpStore.enabled) {
      const cart = await this.getOrCreateCart(userId);
      let discount = 0;
      let couponError = '';
      if (couponCode) {
        try {
          discount = (await this.couponsService.apply(couponCode, 'store', cart.subtotal, userId)).discount;
        } catch (e) {
          couponError = (e as Error).message;
        }
      }
      // Partner prices are already discounted: no coupons are listed for partners (the website refuses them too).
      const offers: StoreCouponOffer[] = role === 'partner' ? [] : (await this.couponsService.listAvailable('store', cart.subtotal, userId)).map((c) => offerFromAppCoupon(c, cart.subtotal));
      return { subtotal: cart.subtotal, discount, shipping: 0, tax: 0, total: cart.subtotal - discount, coupons: couponCode && !couponError ? [couponCode] : [], couponError, cod: true, woo: false, lines: [], offers };
    }
    const q = await this.wpStore.quote(userId, role, addressId ?? (await this.defaultAddress(userId)), couponCode);
    // `offers` are the website coupons ticked "Show in app"; a plugin older than 1.18.0 does not send them.
    return { ...q, offers: q.offers ?? [], woo: true };
  }

  async listCategories() {
    return this.prisma.productCategory.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
    });
  }

  async listProducts(filters: {
    categoryId?: string; search?: string; page?: number; pageSize?: number;
    /** "dog" or "cat": products for that pet (the store's "For <pet>" shelf). */
    tag?: string;
    /** Comma-separated product ids (the partner's "Order again" shelf). */
    ids?: string;
    /** "xs" … "xxl": products with this size in stock. */
    size?: string;
    /** "1": sets and combos only. */
    combo?: string;
    /** "1": only the Bestsellers. */
    best?: string;
  } = {}) {
    const { categoryId, search, page = 1, tag, ids, size, combo, best } = filters;
    const pageSize = Math.max(1, Math.min(50, Number(filters.pageSize) || 20));
    const skip = (Math.max(1, page) - 1) * pageSize;

    const and: Prisma.ProductWhereInput[] = [];
    const where: Prisma.ProductWhereInput = { isActive: true, AND: and };
    if (categoryId) where.categoryId = categoryId;
    if (search) and.push(...searchWhere(String(search)));
    if (tag === 'dog' || tag === 'cat') and.push(petWhere(tag));
    const sized = size ? sizeWhere(String(size)) : null;
    if (sized) and.push(sized);
    if (combo === '1' || combo === 'true') and.push(comboWhere());
    if (best === '1' || best === 'true') {
      // The same rule as the Bestsellers shelf: with nothing ticked, the ones that have sold stand in.
      const ticked = await this.prisma.product.count({ where: { isActive: true, isBestseller: true } });
      and.push(ticked ? { isBestseller: true } : { salesCount: { gt: 0 } });
    }
    if (ids) {
      const list = String(ids).split(',').map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 50);
      where.id = { in: list };
    }

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: pageSize,
        include: { category: true, variants: { where: { stockQty: { gt: 0 } }, orderBy: SIZE_ORDER } },
        // Bestsellers first, then the better sellers. Most products share a rating, so name and id break the tie:
        // without them pages can repeat or skip products.
        orderBy: [{ isBestseller: 'desc' }, { salesCount: 'desc' }, { rating: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.product.count({ where }),
    ]);

    return { data, total, page, pageSize };
  }

  /** What the store can be filtered by, with how many products each choice has. Choices with none are left out. */
  async listFilters() {
    const count = (extra: Prisma.ProductWhereInput) => this.prisma.product.count({ where: { isActive: true, AND: [extra] } });
    const [dog, cat, combos, sizes, combo] = await Promise.all([
      count(petWhere('dog')),
      count(petWhere('cat')),
      count(comboWhere()),
      Promise.all(PET_SIZES.map(async (s) => ({ key: s.key, label: s.label, count: await count(sizeWhere(s.key)!) }))),
      this.prisma.product.findFirst({ where: { isActive: true, imageUrls: { isEmpty: false }, AND: [comboWhere()] }, orderBy: [{ salesCount: 'desc' }, { name: 'asc' }], select: { imageUrls: true } }),
    ]);
    return {
      pets: [{ key: 'dog' as const, label: 'Dogs', count: dog }, { key: 'cat' as const, label: 'Cats', count: cat }].filter((p) => p.count > 0),
      sizes: sizes.filter((s) => s.count > 0),
      combos: { count: combos, imageUrl: combo?.imageUrls[0] ?? null },
    };
  }

  /**
   * The store's "Bestsellers" shelf. The products the admin ticked "Bestseller in app" (plugin) come first; when none
   * is ticked, the ones that have sold the most stand in. A product that never sold is not a bestseller.
   */
  async bestsellers(limit = 8) {
    const take = Math.max(1, Math.min(24, Number.isFinite(limit) ? limit : 8));
    const include = { category: true, variants: { where: { stockQty: { gt: 0 } }, orderBy: SIZE_ORDER } };
    const orderBy = [{ salesCount: 'desc' as const }, { name: 'asc' as const }, { id: 'asc' as const }];
    const starred = await this.prisma.product.findMany({ where: { isActive: true, isBestseller: true }, include, orderBy, take });
    if (starred.length) return { data: starred, source: 'chosen' as const };
    const top = await this.prisma.product.findMany({ where: { isActive: true, salesCount: { gt: 0 } }, include, orderBy, take });
    return { data: top, source: 'sales' as const };
  }

  async getProduct(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { category: true, variants: { orderBy: SIZE_ORDER }, reviews: { take: 20, orderBy: { createdAt: 'desc' } } },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async getOrCreateCart(userId: string) {
    let cart = await this.prisma.cart.findUnique({
      where: { userId },
      include: { items: { include: { product: true, variant: true }, orderBy: { id: 'asc' } } }, // same order every time
    });

    if (!cart) {
      cart = await this.prisma.cart.create({
        data: { userId },
        include: { items: { include: { product: true, variant: true }, orderBy: { id: 'asc' } } }, // same order every time
      });
    }

    return this.formatCart(cart);
  }

  async addToCart(userId: string, productId: string, quantity: number, variantId?: string, isTradeUser = false) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { variants: { orderBy: SIZE_ORDER } },
    });
    if (!product || !product.isActive) throw new NotFoundException('Product not found');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw new BadRequestException('Quantity must be between 1 and 20');
    // Every product has at least one variant (sizes, or "Standard"): pick the first in stock when none is given.
    if (!variantId && product.variants.length) variantId = (product.variants.find((v) => v.stockQty > 0) ?? product.variants[0])!.id;
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    if (variantId && !variant) throw new NotFoundException('That option is not available');
    if (variant && variant.stockQty <= 0) throw new ConflictException('Out of stock');

    const unitPrice = isTradeUser
      ? (variantId
          ? (product.variants.find((v) => v.id === variantId)?.tradePrice ?? product.tradePrice)
          : product.tradePrice)
      : (variantId
          ? (product.variants.find((v) => v.id === variantId)?.retailPrice ?? product.retailPrice)
          : product.retailPrice);

    let cart = await this.prisma.cart.findUnique({ where: { userId } });
    if (!cart) cart = await this.prisma.cart.create({ data: { userId } });

    const existing = await this.prisma.cartItem.findFirst({
      where: { cartId: cart.id, productId, variantId: variantId ?? null },
    });

    if (variant && (existing?.quantity ?? 0) + quantity > variant.stockQty) {
      throw new ConflictException(`Only ${variant.stockQty} left`);
    }
    if (existing) {
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: Math.min(20, existing.quantity + quantity), unitPrice },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId,
          variantId: variantId ?? null,
          quantity,
          unitPrice,
        },
      });
    }

    return this.getOrCreateCart(userId);
  }

  async updateCartItem(userId: string, cartItemId: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 20) throw new BadRequestException('Quantity must be between 0 and 20');
    const cart = await this.prisma.cart.findUniqueOrThrow({ where: { userId } });
    const item = await this.prisma.cartItem.findFirst({ where: { id: cartItemId, cartId: cart.id }, include: { variant: true } });
    if (!item) throw new NotFoundException('Cart item not found');
    // Stock is checked only when asking for more, so a quantity can always be brought down.
    if (item.variant && quantity > item.quantity && quantity > item.variant.stockQty) {
      throw new ConflictException(item.variant.stockQty > 0 ? `Only ${item.variant.stockQty} left` : 'Out of stock');
    }

    if (quantity === 0) {
      await this.prisma.cartItem.delete({ where: { id: cartItemId } });
    } else {
      await this.prisma.cartItem.update({ where: { id: cartItemId }, data: { quantity } });
    }

    return this.getOrCreateCart(userId);
  }

  async applyCoupon(userId: string, couponCode: string, role = 'customer') {
    if (this.wpStore.enabled) {
      const cart = await this.getOrCreateCart(userId);
      const q = await this.quote(userId, role, undefined, couponCode);
      if (q.couponError) throw new BadRequestException(q.couponError);
      await this.prisma.cart.update({ where: { userId }, data: { couponCode } });
      return { ...cart, discount: q.discount, shipping: q.shipping, total: q.total, couponCode };
    }
    const cart = await this.getOrCreateCart(userId);
    const result = await this.couponsService.apply(couponCode, 'store', cart.subtotal, userId);
    await this.prisma.cart.update({ where: { userId }, data: { couponCode } });
    return { ...cart, discount: result.discount, total: cart.subtotal - result.discount, couponCode };
  }

  async checkout(userId: string, addressId: string, paymentMethod: string, couponCode?: string, role = 'customer', expectedTotal?: number) {
    return oneAtATime(`order:${userId}`, async () => {
      // The first tap's order has emptied the cart: a second tap gets that order back, not "Cart is empty".
      if ((await this.getOrCreateCart(userId)).items.length === 0) {
        const again = await this.prisma.storeOrder.findFirst({
          where: { userId, addressId, status: 'placed', createdAt: { gt: new Date(Date.now() - REPEAT_MS) } },
          include: { items: true }, orderBy: { createdAt: 'desc' },
        });
        if (again) return again;
      }
      return this.placeOrder(userId, addressId, paymentMethod, couponCode, role, expectedTotal);
    });
  }

  private async placeOrder(userId: string, addressId: string, paymentMethod: string, couponCode?: string, role = 'customer', expectedTotal?: number) {
    if (this.wpStore.enabled) {
      return this.wpStore.placeOrder(userId, role, addressId, paymentMethod, couponCode, expectedTotal);
    }
    const cart = await this.getOrCreateCart(userId);
    if (cart.items.length === 0) throw new BadRequestException('Cart is empty');

    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!address) throw new NotFoundException('Address not found');

    let discount = 0;
    let appliedCoupon: any = null;
    if (couponCode) {
      const result = await this.couponsService.apply(couponCode, 'store', cart.subtotal, userId);
      discount = result.discount;
      appliedCoupon = result.coupon;
    }

    // Generate order number
    const orderNumber = `WT${Date.now().toString().slice(-8)}`;

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true },
    });

    const order = await this.prisma.storeOrder.create({
      data: {
        orderNumber,
        userId,
        customerName: user.profile ? `${user.profile.firstName} ${user.profile.lastName}` : 'Customer',
        customerPhone: user.phone,
        addressId,
        addressLine: addressText(address),
        subtotal: cart.subtotal,
        discount,
        shippingFee: 0,
        total: cart.subtotal - discount,
        couponCode: couponCode ?? null,
        paymentMethod,
        paymentStatus: 'pending',
        status: 'placed',
        items: {
          create: cart.items.map((i: {
            productId: string; variantId: string | null;
            productName: string; variantName: string | null;
            imageUrl: string | null; quantity: number;
            unitPrice: number; totalPrice: number;
          }) => ({
            productId: i.productId,
            variantId: i.variantId,
            productName: i.productName,
            variantName: i.variantName,
            imageUrl: i.imageUrl,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            totalPrice: i.quantity * i.unitPrice,
          })),
        },
      },
      include: { items: true },
    });

    // Clear cart
    await this.prisma.cartItem.deleteMany({ where: { cart: { userId } } });
    await this.prisma.cart.update({ where: { userId }, data: { couponCode: null } });

    if (appliedCoupon) {
      await this.couponsService.recordRedemption(appliedCoupon.id, userId, undefined, order.id);
    }

    return order;
  }

  private formatCart(cart: any) {
    const items = (cart.items ?? []).map((i: any) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      productName: i.product?.name ?? '',
      variantName: i.variant?.name ?? null,
      // The chosen size or colour's own photo, so a blue harness is not shown as the black one.
      imageUrl: i.variant?.imageUrl ?? i.product?.imageUrls?.[0] ?? null,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      // The printed price, for the "you save" figures. Never below what is charged.
      mrp: Math.max(Number(i.variant?.mrp ?? i.product?.mrp ?? 0), Number(i.unitPrice)),
      totalPrice: Number(i.unitPrice) * i.quantity,
    }));

    const subtotal = items.reduce((s: number, i: any) => s + i.totalPrice, 0);
    return {
      id: cart.id,
      userId: cart.userId,
      items,
      subtotal,
      discount: 0,
      total: subtotal,
      couponCode: cart.couponCode ?? null,
      updatedAt: cart.updatedAt,
    };
  }
}
