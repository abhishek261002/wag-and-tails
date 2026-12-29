import { Injectable, UnauthorizedException, ConflictException, ForbiddenException, Logger, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { prepareSignup } from './customer-signup.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { reviewApp } from './review-accounts.js';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { addDays } from 'date-fns';

const partnerSignupSecret = () => `${process.env['JWT_SECRET'] ?? 'dev-secret-change-me'}:partner-signup`;

// How long an exchanged refresh token is still accepted.
const ROTATION_GRACE_MS = 60_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService
  ) {}

  async requestOtp(phone: string) {
    return this.otpService.sendOtp(phone);
  }

  async verifyOtp(phone: string, otp: string) {
    // Each store reviewers' code opens its own app only.
    if (reviewApp(phone) === 'partner') throw new ForbiddenException('This number is a partner account. Please use the Wag & Tails Partner app.');
    // Only the customer account: the same number may also have a partner account, which has its own app and sign-in.
    const existing = await this.prisma.user.findUnique({ where: { phone_role: { phone, role: 'customer' } } });

    if (existing) {
      // Returning user: this OTP check *is* the login, so consume it now
      // and hand back full tokens — there's no separate registration step
      // to consume it later, and leaving it unconsumed would let the same
      // code be replayed.
      const valid = await this.otpService.verifyOtp(phone, otp);
      if (!valid) throw new UnauthorizedException('Invalid or expired OTP');
      const session = await this.issueTokens(existing.id, existing.role);
      return { isNewUser: false, ...session };
    }

    // New user: check-only, so the client can confirm the code before the
    // register step actually completes the account and consumes it.
    const valid = await this.otpService.verifyOtp(phone, otp, { consume: false });
    if (!valid) throw new UnauthorizedException('Invalid or expired OTP');
    if (await this.isTeamNumber(phone)) throw new ForbiddenException('This number cannot be used to log in here.');
    const sessionToken = this.jwtService.sign(
      { phone, purpose: 'otp_verified' },
      { expiresIn: '10m', secret: process.env['JWT_SECRET'] }
    );
    return { isNewUser: true, sessionToken };
  }

  /** Staff and admins sign in with email and password; their numbers never open a customer or partner account. */
  private async isTeamNumber(phone: string) {
    return !!(await this.prisma.user.findFirst({ where: { phone, role: { in: ['staff', 'admin'] } }, select: { id: true } }));
  }

  /**
   * Creates a customer account after the phone OTP: name, city and at least one pet, all in one transaction, so a
   * customer can never end up registered without a pet. The OTP is consumed here (the verify step only checked it).
   */
  async registerCustomer(body: { phone?: unknown; otp?: unknown }) {
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
    if (!phone || !otp) throw new BadRequestException('Phone number and code are required');
    if (reviewApp(phone) === 'partner') throw new ForbiddenException('This number cannot be used here.');
    // Validate everything before spending the one-time code, so a typo in the form does not force a new OTP.
    const data = prepareSignup(body);

    const already = await this.prisma.user.findFirst({
      where: { role: 'customer', OR: [{ phone }, ...(data.email ? [{ email: data.email }] : [])] },
      select: { phone: true },
    });
    if (already) {
      throw new ConflictException(already.phone === phone ? 'An account with this phone number already exists. Please log in.' : 'That email is already used by another account');
    }
    if (await this.isTeamNumber(phone)) throw new ForbiddenException('This number cannot be used here.');

    const valid = await this.otpService.verifyOtp(phone, otp);
    if (!valid) throw new UnauthorizedException('Invalid or expired OTP');

    let userId: string;
    try {
      // One nested create: Prisma runs it as a single atomic write, so there is no half-made account and no
      // multi-step transaction to time out on a slow connection.
      const user = await this.prisma.user.create({
        data: {
          phone,
          email: data.email,
          role: 'customer',
          isActive: true,
          profile: { create: { firstName: data.firstName, lastName: data.lastName } },
          customerProfile: { create: { city: data.city } },
          pets: {
            create: data.pets.map((p) => ({
              name: p.name,
              species: p.species,
              breed: p.breed,
              sex: p.sex,
              dateOfBirth: new Date(`${p.dateOfBirth}T00:00:00Z`),
              // Vaccinations are recorded later from the pet's health records.
              vaccinationStatus: 'unknown' as const,
            })),
          },
        },
        select: { id: true },
      });
      userId = user.id;
    } catch (err: any) {
      // Two sign-ups for the same number at once: the second one loses the unique-key race.
      if (err?.code === 'P2002') throw new ConflictException('An account with this phone number or email already exists. Please log in.');
      throw err;
    }

    return this.issueTokens(userId, 'customer');
  }

  /**
   * The partner app's sign-in: the code on WhatsApp. Separate from the customers' one, and it only ever signs in a
   * partner: team accounts keep their password. A customer with the same number is a separate account. A new number gets a short-lived proof to finish signing up with.
   */
  async verifyPartnerOtp(phone: string, otp: string) {
    // Each store reviewers' code opens its own app only.
    if (reviewApp(phone) === 'customer') throw new ForbiddenException('This number cannot be used to log in here.');
    const valid = await this.otpService.verifyOtp(phone, otp);
    if (!valid) throw new UnauthorizedException('Invalid or expired OTP');
    const existing = await this.prisma.user.findUnique({ where: { phone_role: { phone, role: 'partner' } } });
    if (!existing) {
      // The reviewers' account is made by us; its code never opens a sign-up.
      if (reviewApp(phone)) throw new ForbiddenException('This number cannot be used to log in here. Please contact us.');
      if (await this.isTeamNumber(phone)) throw new ForbiddenException('This number cannot be used to log in here. Please contact us.');
      // Its own secret, so this can never be used as a sign-in token.
      const signupToken = this.jwtService.sign({ phone, purpose: 'partner_signup' }, { expiresIn: '1h', secret: partnerSignupSecret() });
      return { isNewUser: true as const, signupToken };
    }
    if (!existing.isActive) throw new ForbiddenException('This number cannot be used to log in here. Please contact us.');
    return { isNewUser: false as const, ...(await this.issueTokens(existing.id, existing.role)) };
  }

  /**
   * Creates the partner account once the number is proven, so the partner can add the Aadhaar number and card photos
   * and follow the application. It stays 'pending' until the team has checked them and approves.
   */
  async registerPartner(data: {
    signupToken: string;
    email?: string;
    firstName: string;
    lastName: string;
    age: number;
    address: string;
    city: string;
    modes: string[];
    groomsCats?: boolean;
  }) {
    let phone: string;
    try {
      const proof = this.jwtService.verify(data.signupToken, { secret: partnerSignupSecret() }) as { phone?: string; purpose?: string };
      if (proof.purpose !== 'partner_signup' || !proof.phone) throw new Error('wrong token');
      phone = proof.phone;
    } catch {
      throw new UnauthorizedException('Please verify your mobile number again.');
    }

    const email = data.email?.trim().toLowerCase() || null;
    const existing = await this.prisma.user.findFirst({ where: { role: 'partner', OR: [{ phone }, ...(email ? [{ email }] : [])] }, select: { phone: true } });
    if (existing) throw new ConflictException(existing.phone === phone ? 'An account with this number already exists. Please log in.' : 'That email is already used by another account');

    const modes = Array.from(new Set(data.modes));
    // Walking is dogs only; a groomer may opt out of cats.
    const petSpecies = modes.includes('grooming') && data.groomsCats === false ? ['dog'] : ['dog', 'cat'];

    try {
      const user = await this.prisma.user.create({
        data: {
          phone,
          email,
          role: 'partner',
          isActive: true,
          profile: { create: { firstName: data.firstName, lastName: data.lastName } },
          partnerProfile: {
            create: { status: 'pending', modes, petSpecies, age: data.age, address: data.address, city: data.city },
          },
        },
      });

      return this.issueTokens(user.id, user.role);
    } catch (err: any) {
      if (err?.code === 'P2002') throw new ConflictException('Account already exists with this phone or email');
      throw err;
    }
  }

  async loginWithEmail(email: string, password: string) {
    // One email can belong to a customer and a partner account; the password says which one is meant.
    const users = await this.prisma.user.findMany({ where: { email, isActive: true } });
    if (!users.length) throw new UnauthorizedException('Invalid credentials');
    if (!users.some((u) => u.passwordHash)) throw new UnauthorizedException('Please login with OTP');
    for (const user of users) {
      if (user.passwordHash && (await bcrypt.compare(password, user.passwordHash))) return this.issueTokens(user.id, user.role);
    }
    throw new UnauthorizedException('Invalid credentials');
  }

  async refreshTokens(refreshToken: string) {
    const record = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });

    // On a weak connection the app can miss the answer that carried its new token and ask again with the old one.
    // For a minute after the exchange that is still accepted, so nobody is signed out for it.
    const justRotated = !!record?.rotatedAt && Date.now() - record.rotatedAt.getTime() < ROTATION_GRACE_MS;
    if (!record || record.expiresAt < new Date() || (record.revoked && !justRotated)) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate refresh token. The minute counts from the first exchange only.
    await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revoked: false },
      data: { revoked: true, rotatedAt: new Date() },
    });

    return this.issueTokens(record.userId, record.user.role);
  }

  async logout(refreshToken: string) {
    const record = await this.prisma.refreshToken.findUnique({ where: { token: refreshToken }, select: { userId: true } });
    if (!record) return;
    await this.prisma.refreshToken.updateMany({ where: { token: refreshToken }, data: { revoked: true, rotatedAt: null } });
    // Signing out is immediate: a token exchanged a moment ago must not open the account again.
    await this.prisma.refreshToken.updateMany({ where: { userId: record.userId, rotatedAt: { not: null } }, data: { rotatedAt: null } });
  }

  async registerPushToken(userId: string, token: string, platform: string) {
    if (!/^Expo(nent)?PushToken\[[^\]\s]+\]$/.test(token)) throw new BadRequestException('Invalid push token');
    if (!['ios', 'android', 'web'].includes(platform)) throw new BadRequestException('Invalid platform');
    // A device that signs in as someone else moves its token, so the previous account stops getting its pushes.
    await this.prisma.pushToken.upsert({
      where: { token },
      update: { userId, platform, updatedAt: new Date() },
      create: { userId, token, platform },
    });
  }

  async removePushToken(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { userId, token } });
  }

  private async issueTokens(userId: string, role: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true },
    });

    const payload = { sub: userId, role };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = uuidv4();

    await this.prisma.refreshToken.create({
      data: {
        token: refreshToken,
        userId,
        expiresAt: addDays(new Date(), 30),
      },
    });

    return {
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      },
      profile: user.profile,
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900, // 15 min in seconds
      },
    };
  }
}
