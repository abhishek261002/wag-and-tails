import { PaymentsService } from './payments.service';

describe('who is paying, for the payment window', () => {
  const payerOf = (user: unknown) => {
    const s = Object.create(PaymentsService.prototype) as any;
    s.prisma = { user: { findUnique: jest.fn(async () => user) } };
    return s.payerOf('u1');
  };

  it('is the signed-in account', async () => {
    await expect(payerOf({ phone: '+919000000101', email: 'a@example.com', profile: { firstName: 'Asha', lastName: 'Rao' } }))
      .resolves.toEqual({ contact: '+919000000101', email: 'a@example.com', name: 'Asha Rao' });
  });

  it('copes with a missing email or name', async () => {
    await expect(payerOf({ phone: '+919000000101', email: null, profile: null })).resolves.toEqual({ contact: '+919000000101', email: '', name: '' });
  });
});
