import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('phone-code login', () => {
  /** The number has one account of each of these kinds. */
  const login = (...roles: string[]) => {
    const service = Object.create(AuthService.prototype) as any;
    const account = (role: string) => (roles.includes(role) ? { id: role, role, isActive: true } : null);
    Object.assign(service, {
      prisma: {
        user: {
          findUnique: jest.fn(async ({ where }: any) => account(where.phone_role.role)),
          findFirst: jest.fn(async ({ where }: any) => where.role.in.map(account).find(Boolean) ?? null),
        },
      },
      otpService: { verifyOtp: jest.fn(async () => true) },
      jwtService: { sign: jest.fn(() => 'proof') },
      issueTokens: jest.fn(async () => ({ tokens: { accessToken: 'a', refreshToken: 'r' } })),
    });
    return service;
  };

  it('each app opens its own account when one number has both', async () => {
    const service = login('customer', 'partner');
    await expect(service.verifyOtp('+919000000101', '123456')).resolves.toMatchObject({ isNewUser: false });
    expect(service.issueTokens).toHaveBeenLastCalledWith('customer', 'customer');
    await expect(service.verifyPartnerOtp('+919000000101', '123456')).resolves.toMatchObject({ isNewUser: false });
    expect(service.issueTokens).toHaveBeenLastCalledWith('partner', 'partner');
  });

  it('a customer can sign up as a partner and the other way round, without being signed in to the existing account', async () => {
    const customer = login('customer');
    await expect(customer.verifyPartnerOtp('+919000000101', '123456')).resolves.toMatchObject({ isNewUser: true });
    const partner = login('partner');
    await expect(partner.verifyOtp('+919000000101', '123456')).resolves.toMatchObject({ isNewUser: true });
    expect(customer.issueTokens).not.toHaveBeenCalled();
    expect(partner.issueTokens).not.toHaveBeenCalled();
  });

  it.each(['staff', 'admin'])('never signs in or signs up a %s number, even with the right code', async (role) => {
    const service = login(role);
    await expect(service.verifyOtp('+919900000000', '123456')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.verifyPartnerOtp('+919900000000', '123456')).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.issueTokens).not.toHaveBeenCalled();
  });
});
