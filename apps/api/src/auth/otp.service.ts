import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { addMinutes } from 'date-fns';
import { randomInt } from 'crypto';
import { authLimitsOff } from './auth-limits.js';
import { WpClientService } from '../wp/wp-client.service.js';
import { toPluginPhone } from '../wp/wp-link.js';

const OTP_LENGTH = 6;
const OTP_EXPIRY_MINUTES = 10;
/** Wrong tries one code survives; after that a new code is needed. */
const MAX_TRIES = 5;
/** Codes one number can ask for. With MAX_TRIES this leaves about 100 guesses a day out of a million. */
const MAX_CODES = [{ minutes: 15, codes: 6 }, { minutes: 24 * 60, codes: 20 }];

const tooMany = (message: string) => new HttpException({ statusCode: 429, code: 'OTP_LIMIT', message }, HttpStatus.TOO_MANY_REQUESTS);

function generateOtp(): string {
  return Array.from({ length: OTP_LENGTH }, () => randomInt(0, 10)).join('');
}

/**
 * App store reviewers cannot receive our WhatsApp codes, so one number can have a fixed code: REVIEW_LOGIN_PHONE
 * (+91…) and REVIEW_LOGIN_CODE (6 digits). It signs in to the customer app only (see AuthService), and wrong codes are
 * counted as for anyone else. Leave either one empty to switch it off.
 */
export function reviewCode(phone: string): string | null {
  const code = process.env['REVIEW_LOGIN_CODE'] ?? '';
  return !!process.env['REVIEW_LOGIN_PHONE'] && phone === process.env['REVIEW_LOGIN_PHONE'] && /^\d{6}$/.test(code) ? code : null;
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(private prisma: PrismaService, private wp: WpClientService) {}

  /**
   * Codes go out on WhatsApp only (client decision, Dec 2026), through the website plugin, where the WhatsApp Business
   * account and the approved login-code template are already set up. "mock" (the default, for testing) hands the code
   * back in the answer instead: never use it with real customers.
   */
  private channel(): 'mock' | 'whatsapp' {
    const v = process.env['OTP_PROVIDER'] || process.env['SMS_PROVIDER'] || 'mock';
    if (v === 'mock' || v === 'whatsapp') return v;
    this.logger.error(`Unknown OTP_PROVIDER "${v}": use "mock" or "whatsapp"`);
    throw new ServiceUnavailableException('Login codes are not set up yet. Please contact us.');
  }

  async sendOtp(phone: string): Promise<{ otp?: string }> {
    if (!authLimitsOff()) {
      for (const { minutes, codes } of MAX_CODES) {
        const sent = await this.prisma.otpToken.count({ where: { phone, createdAt: { gte: addMinutes(new Date(), -minutes) } } });
        if (sent >= codes) throw tooMany(minutes < 60 ? 'Too many codes requested. Please wait 15 minutes and try again.' : 'Too many codes requested today. Please try again tomorrow or contact us.');
      }
    }
    const channel = this.channel();
    const ten = toPluginPhone(phone);
    if (channel === 'whatsapp' && !ten) throw new BadRequestException('Enter a valid Indian mobile number.');
    const fixed = reviewCode(phone);
    const otp = fixed ?? generateOtp();
    const expiresAt = addMinutes(new Date(), OTP_EXPIRY_MINUTES);

    // Invalidate old OTPs for this phone
    await this.prisma.otpToken.updateMany({
      where: { phone, used: false },
      data: { used: true },
    });

    await this.prisma.otpToken.create({
      data: { phone, otp, expiresAt },
    });

    if (fixed) return {}; // the reviewer already has it; nothing is sent

    if (channel === 'mock') {
      this.logger.log(`[MOCK OTP] Phone: ${phone} → OTP: ${otp}`);
      return { otp };
    }

    try {
      await this.wp.post('otp', { phone: ten, code: otp });
    } catch (err) {
      // The code never reached anyone, so it must not stay usable. The code itself is never logged.
      await this.prisma.otpToken.updateMany({ where: { phone, otp }, data: { used: true } });
      this.logger.error(`WhatsApp code not sent: ${(err as Error).message}`);
      throw new ServiceUnavailableException('We could not send the code on WhatsApp. Check the number has WhatsApp and try again.');
    }
    return {};
  }

  // `consume: false` only checks validity (used by the standalone verify
  // endpoint, which lets the client confirm the code before a later step —
  // e.g. register — actually completes the action). Consuming steps use the
  // default so the same code can't be replayed once an account is created.
  async verifyOtp(phone: string, otp: string, options?: { consume?: boolean }): Promise<boolean> {
    const live = { phone, used: false, expiresAt: { gte: new Date() } };
    const record = await this.prisma.otpToken.findFirst({ where: live, orderBy: { createdAt: 'desc' } });
    if (!record) return false;

    // The try is counted before the code is compared, in one conditional write, so many guesses sent at the same
    // moment cannot all slip in under the limit.
    const counted = await this.prisma.otpToken.updateMany({ where: { id: record.id, used: false, attempts: { lt: MAX_TRIES } }, data: { attempts: { increment: 1 } } });
    if (counted.count === 0) throw tooMany('Too many wrong codes. Please ask for a new code.');
    if (record.otp !== otp) return false;

    // A right answer is not a wrong try.
    await this.prisma.otpToken.update({ where: { id: record.id }, data: options?.consume === false ? { attempts: { decrement: 1 } } : { used: true } });
    return true;
  }
}
