import {
  Controller,
  Post,
  Delete,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { AuthService } from './auth.service.js';
import { authLimitsOff } from './auth-limits.js';
import { CurrentUser } from '../common/decorators.js';

/** Per connection (the customer's internet address), on top of the limits per phone number in OtpService. */
const perConnection = (limit: number, minutes: number) => Throttle({ default: { limit: () => (authLimitsOff() ? 1_000_000 : limit), ttl: minutes * 60_000 } });

class OtpRequestDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+[1-9]\d{9,14}$/, { message: 'Enter a valid phone number with country code' })
  phone!: string;
}

class OtpVerifyDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+[1-9]\d{9,14}$/, { message: 'Enter a valid phone number with country code' })
  phone!: string;

  @IsString()
  @IsNotEmpty()
  otp!: string;
}

// Customer sign-up. Only the shape is checked here; prepareSignup (customer-signup.ts) validates the content,
// including each pet, and names the exact field that is wrong.
class RegisterDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+[1-9]\d{9,14}$/, { message: 'Enter a valid phone number with country code' })
  phone!: string;

  @IsString()
  @IsNotEmpty()
  otp!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  // Raw pass-through: the global pipe's implicit conversion would otherwise wrap each pet in an array.
  @Transform(({ obj }) => obj.pets)
  @IsArray()
  pets!: unknown[];
}

class RegisterPartnerDto {
  /** Proof the mobile number was verified (from POST /auth/partner/otp/verify). */
  @IsString()
  @IsNotEmpty()
  signupToken!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  lastName!: string;

  @IsInt()
  @Min(18)
  age!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address!: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  // What the partner wants to do: groomer, walker, or both.
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(['grooming', 'walking'], { each: true })
  modes!: string[];

  // Groomers only: whether they also take cat grooming jobs (default yes).
  @IsOptional()
  @IsBoolean()
  groomsCats?: boolean;
}

class LoginDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

class RefreshDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

class PushTokenDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @IsNotEmpty()
  platform!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('otp/request')
  @UseGuards(ThrottlerGuard)
  @perConnection(30, 60)
  @HttpCode(HttpStatus.OK)
  requestOtp(@Body() body: OtpRequestDto) {
    return this.authService.requestOtp(body.phone);
  }

  @Post('otp/verify')
  @UseGuards(ThrottlerGuard)
  @perConnection(60, 60)
  @HttpCode(HttpStatus.OK)
  verifyOtp(@Body() body: OtpVerifyDto) {
    return this.authService.verifyOtp(body.phone, body.otp);
  }

  @Post('partner/otp/verify')
  @UseGuards(ThrottlerGuard)
  @perConnection(60, 60)
  @HttpCode(HttpStatus.OK)
  verifyPartnerOtp(@Body() body: OtpVerifyDto) {
    return this.authService.verifyPartnerOtp(body.phone, body.otp);
  }

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @perConnection(40, 60)
  register(@Body() body: RegisterDto) {
    return this.authService.registerCustomer(body);
  }

  // Signing up needs no phone code, so one connection cannot make accounts without end.
  @Post('register/partner')
  @UseGuards(ThrottlerGuard)
  @perConnection(20, 60)
  registerPartner(@Body() body: RegisterPartnerDto) {
    return this.authService.registerPartner(body);
  }

  @Post('login')
  @UseGuards(ThrottlerGuard)
  @perConnection(20, 15)
  @HttpCode(HttpStatus.OK)
  login(@Body() body: LoginDto) {
    return this.authService.loginWithEmail(body.email, body.password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() body: RefreshDto) {
    return this.authService.refreshTokens(body.refreshToken);
  }

  @Post('logout')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Body() body: RefreshDto) {
    return this.authService.logout(body.refreshToken);
  }

  @Post('push-token')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  registerPushToken(@CurrentUser() user: { sub: string }, @Body() body: PushTokenDto) {
    return this.authService.registerPushToken(user.sub, body.token, body.platform);
  }

  // Called on logout so a signed-out device stops receiving that account's notifications.
  @Delete('push-token')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  removePushToken(@CurrentUser() user: { sub: string }, @Body() body: { token: string }) {
    return this.authService.removePushToken(user.sub, String(body?.token ?? ''));
  }
}