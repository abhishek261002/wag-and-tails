import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';

const REVIEW = '+916000000001', OTHER = '+919000000101';

describe('the app store reviewers\' login', () => {
  const env = { ...process.env };
  beforeEach(() => { Object.assign(process.env, { OTP_PROVIDER: 'whatsapp', REVIEW_LOGIN_PHONE: REVIEW, REVIEW_LOGIN_CODE: '482913' }); });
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
});
