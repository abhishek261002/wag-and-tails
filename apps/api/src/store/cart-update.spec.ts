import { BadRequestException, ConflictException } from '@nestjs/common';
import { StoreService } from './store.service';

describe('changing a cart quantity', () => {
  const setup = (quantity: number, stockQty: number) => {
    const cartItem = {
      findFirst: jest.fn(async () => ({ id: 'i1', quantity, variant: { stockQty } })),
      update: jest.fn(),
      delete: jest.fn(),
    };
    const prisma = { cart: { findUniqueOrThrow: jest.fn(async () => ({ id: 'c1' })) }, cartItem };
    const service = new StoreService(prisma as any, {} as any, {} as any);
    jest.spyOn(service, 'getOrCreateCart').mockResolvedValue({ items: [] } as any);
    return { service, cartItem };
  };

  it('removes the product at 0', async () => {
    const { service, cartItem } = setup(1, 5);
    await service.updateCartItem('u1', 'i1', 0);
    expect(cartItem.delete).toHaveBeenCalled();
  });

  it.each([-1, 21, 1.5, Number.NaN])('refuses the quantity %p', async (bad) => {
    await expect(setup(1, 50).service.updateCartItem('u1', 'i1', bad)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses more than is in stock', async () => {
    await expect(setup(2, 2).service.updateCartItem('u1', 'i1', 3)).rejects.toBeInstanceOf(ConflictException);
  });

  it('always lets a quantity come down, even when stock has dropped below it', async () => {
    const { service, cartItem } = setup(4, 1);
    await service.updateCartItem('u1', 'i1', 3);
    expect(cartItem.update).toHaveBeenCalledWith({ where: { id: 'i1' }, data: { quantity: 3 } });
  });
});
