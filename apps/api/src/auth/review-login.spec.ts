import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { isReviewPartner, realPartnersOnly, reviewCode, jobsForPartner } from './review-accounts';

const REVIEW = '+916000000001', PARTNER = '+916000000002', OTHER = '+919000000101';

describe('the app store reviewers\' login', () => {
  const env = { ...process.env };
  beforeEach(() => { Object.assign(process.env, { OTP_PROVIDER: 'whatsapp', REVIEW_LOGIN_PHONE: REVIEW, REVIEW_LOGIN_CODE: '482913', REVIEW_PARTNER_PHONE: PARTNER, REVIEW_PARTNER_CODE: '593024' }); });
  afterEach(() => { process.env = { ...env }; });

  const make = (sentBefore = 0) => {
    const saved: { phone: string; otp: string }[] = [];
    const prisma = { otpToken: { count: jest.fn(async () => sentBefore), updateMany: jest.fn(), create: jest.fn(async ({ data }: any) => { saved.push(data); }) } };
    const wp = { post: jest.fn() };
    return { saved, wp, service: new OtpService(prisma as any, wp as any) };
  };

  it('uses the fixed code for that number, sends nothing and never returns the code', async () => {
    const { saved, wp, service } = make();
    await expect(service.sendOtp(REVIEW)).resolves.toEqual({});
    expect(saved[0]!.otp).toBe('482913');
    expect(wp.post).not.toHaveBeenCalled();
  });

  it('everyone else still gets a random code on WhatsApp', async () => {
    const { saved, wp, service } = make();
    await service.sendOtp(OTHER);
    expect(saved[0]!.otp).toMatch(/^\d{6}$/);
    expect(wp.post).toHaveBeenCalledWith('otp', { phone: OTHER.slice(3), code: saved[0]!.otp });
  });

  it.each([['', '482913'], [REVIEW, ''], [REVIEW, '1234']])('is off when the number or code is missing or malformed (%s / %s)', async (phone, code) => {
    Object.assign(process.env, { REVIEW_LOGIN_PHONE: phone, REVIEW_LOGIN_CODE: code });
    const { wp, service } = make();
    await service.sendOtp(REVIEW);
    expect(wp.post).toHaveBeenCalled();
  });

  it('has the same limit on asking for codes', async () => {
    await expect(make(99).service.sendOtp(REVIEW)).rejects.toMatchObject({ status: 429 });
  });

  it('does not open the partner app', async () => {
    const auth = Object.create(AuthService.prototype) as any;
    auth.otpService = { verifyOtp: jest.fn(async () => true) };
    await expect(auth.verifyPartnerOtp(REVIEW, '482913')).rejects.toBeInstanceOf(ForbiddenException);
    expect(auth.otpService.verifyOtp).not.toHaveBeenCalled();
  });

  describe('for the partner app', () => {
    const auth = (user: unknown) => {
      const a = Object.create(AuthService.prototype) as any;
      a.otpService = { verifyOtp: jest.fn(async () => true) };
      a.prisma = { user: { findUnique: jest.fn(async () => user), findFirst: jest.fn(async () => null) } };
      a.jwtService = { sign: jest.fn(() => 'token') };
      a.issueTokens = jest.fn(async () => ({ accessToken: 'a' }));
      return a;
    };
    const db = (phone: string) => ({ user: { findUnique: jest.fn(async () => ({ phone })) } }) as any;

    it('has its own fixed code', () => {
      expect(reviewCode(PARTNER)).toBe('593024');
      expect(reviewCode(REVIEW)).toBe('482913');
      expect(reviewCode(OTHER)).toBeNull();
    });

    it('opens the partner account, never the customer app or a sign-up', async () => {
      await expect(auth({ id: 'p', role: 'partner', isActive: true }).verifyPartnerOtp(PARTNER, '593024')).resolves.toMatchObject({ isNewUser: false });
      await expect(auth(null).verifyPartnerOtp(PARTNER, '593024')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(auth(null).verifyOtp(PARTNER, '593024')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(auth(null).registerCustomer({ phone: PARTNER, otp: '593024' })).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('sees only the review customer\'s jobs, and real partners see all but their own bookings', async () => {
      await expect(jobsForPartner(db(PARTNER), 'p')).resolves.toEqual({ customer: { phone: REVIEW } });
      await expect(jobsForPartner(db(OTHER), 'p')).resolves.toEqual({ customer: { phone: { not: OTHER } } });
      delete process.env['REVIEW_LOGIN_PHONE'];
      await expect(jobsForPartner(db(PARTNER), 'p')).resolves.toEqual({ customer: { phone: 'none' } });
    });

    it('is left out when partners are alerted or offered, and nothing changes when it is off', async () => {
      expect(realPartnersOnly()).toEqual({ user: { phone: { not: PARTNER } } });
      await expect(isReviewPartner(db(PARTNER), 'p')).resolves.toBe(true);
      delete process.env['REVIEW_PARTNER_PHONE'];
      expect(realPartnersOnly()).toEqual({});
      await expect(isReviewPartner(db(PARTNER), 'p')).resolves.toBe(false);
    });
  });
});
