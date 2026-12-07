import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { checkSigned } from './wp-connector.controller.js';
import { WpAccountService } from './wp-account.service.js';

// What a website customer does about their own booking in My account (server to server, signed with the same secret as the
// rest of the plugin's calls; the plugin has already checked who is logged in and sends their phone number):
//   GET  /api/v1/connector/customer/booking          the live booking card: groomer, steps, codes, map link, refund
//   GET  /api/v1/connector/customer/booking/quote    what cancelling or moving costs right now
//   POST /api/v1/connector/customer/booking/cancel   cancel, with the same rules and fees as the app
//   POST /api/v1/connector/customer/booking/move     move to another time
//   POST /api/v1/connector/customer/booking/review   rate the groomer after the groom
@ApiExcludeController()
@SkipThrottle()
@Controller('connector/customer/booking')
export class WpAccountController {
  constructor(private account: WpAccountService) {}

  @Get()
  detail(@Req() req: any, @Query() q: { ref?: string; phone?: string }) {
    checkSigned(req);
    return this.account.detail(String(q?.ref ?? ''), String(q?.phone ?? ''));
  }

  @Get('quote')
  quote(@Req() req: any, @Query() q: { ref?: string; phone?: string }) {
    checkSigned(req);
    return this.account.quote(String(q?.ref ?? ''), String(q?.phone ?? ''));
  }

  @Post('cancel')
  @HttpCode(200)
  cancel(@Req() req: any, @Body() b: { ref?: string; phone?: string; reason?: string }) {
    checkSigned(req);
    return this.account.cancel(String(b?.ref ?? ''), String(b?.phone ?? ''), String(b?.reason ?? ''));
  }

  @Post('move')
  @HttpCode(200)
  move(@Req() req: any, @Body() b: { ref?: string; phone?: string; date?: string; start?: string; reason?: string }) {
    checkSigned(req);
    return this.account.reschedule(String(b?.ref ?? ''), String(b?.phone ?? ''), String(b?.date ?? ''), String(b?.start ?? ''), b?.reason ? String(b.reason).slice(0, 200) : undefined);
  }

  @Post('review')
  @HttpCode(200)
  review(@Req() req: any, @Body() b: { ref?: string; phone?: string; rating?: number; comment?: string }) {
    checkSigned(req);
    return this.account.review(String(b?.ref ?? ''), String(b?.phone ?? ''), Number(b?.rating), b?.comment ? String(b.comment) : undefined);
  }
}
