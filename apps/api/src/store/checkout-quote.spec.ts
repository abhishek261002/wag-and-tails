import { StoreService } from './store.service';

const cartRow = (over: Record<string, unknown> = {}) => ({
  id: 'i1', productId: 'p1', variantId: 'v1', quantity: 2, unitPrice: 248,
  product: { name: 'Shampoo', mrp: 999, imageUrls: ['a.jpg'] }, variant: { name: '100 ml', mrp: 300 }, ...over,
});
const withCart = (items: unknown[]) => ({ cart: { findUnique: jest.fn(async () => ({ id: 'c1', userId: 'u1', items })) } });

describe('MRP on cart lines', () => {
  const mrpOf = async (row: unknown) => (await new StoreService(withCart([row]) as any, {} as any, {} as any).getOrCreateCart('u1')).items[0].mrp;

  it("uses the size's MRP", async () => {
    expect(await mrpOf(cartRow())).toBe(300);
  });

  it("falls back to the product's MRP", async () => {
    expect(await mrpOf(cartRow({ variantId: null, variant: null }))).toBe(999);
  });

  it('is never below the price charged', async () => {
    expect(await mrpOf(cartRow({ variant: { name: '100 ml', mrp: 200 } }))).toBe(248);
  });
});

describe('coupons in a quote', () => {
  const offer = { code: 'WELCOME10', eligible: true };

  it("passes on the website's list", async () => {
    const wp = { enabled: true, quote: jest.fn(async () => ({ total: 100, offers: [offer] })) };
    const q = await new StoreService({} as any, {} as any, wp as any).quote('u1', 'customer', 'a1');
    expect(q.offers).toEqual([offer]);
    expect(q.woo).toBe(true);
  });

  it('is an empty list when the website plugin is older and sends none', async () => {
    const wp = { enabled: true, quote: jest.fn(async () => ({ total: 100 })) };
    const q = await new StoreService({} as any, {} as any, wp as any).quote('u1', 'customer', 'a1');
    expect(q.offers).toEqual([]);
  });

  const appCoupon = { code: 'APP200', description: 'Test', discountType: 'flat', discountValue: 200, maxDiscount: null, minOrderValue: 1000, eligible: false, reason: 'Add ₹504 more to use this coupon', discount: 0 };
  const local = () => {
    const coupons = { listAvailable: jest.fn(async () => [appCoupon]), apply: jest.fn() };
    return { coupons, service: new StoreService(withCart([cartRow()]) as any, coupons as any, { enabled: false } as any) };
  };

  it('without the website, lists app coupons with how much is missing', async () => {
    const q = await local().service.quote('u1', 'customer', 'a1');
    expect(q.offers).toEqual([expect.objectContaining({ code: 'APP200', eligible: false, shortBy: 504 })]);
  });

  it('lists none for partners, whose prices are already discounted', async () => {
    const { service, coupons } = local();
    expect((await service.quote('u1', 'partner', 'a1')).offers).toEqual([]);
    expect(coupons.listAvailable).not.toHaveBeenCalled();
  });
});
