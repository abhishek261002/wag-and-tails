import { Controller, Get, Post, Patch, Put, Param, Body, Query, UseGuards, HttpCode, Delete, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PartnersService } from './partners.service.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { RolesGuard } from '../common/roles.guard.js';

@ApiTags('partner')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('partner')
export class PartnersController {
  constructor(private partnersService: PartnersService) {}

  @Get('profile')
  @Roles('partner')
  getProfile(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getProfile(user.sub);
  }

  @Patch('profile')
  @Roles('partner')
  updateProfile(@CurrentUser() user: { sub: string }, @Body() body: any) {
    return this.partnersService.updateProfile(user.sub, body);
  }

  @Patch('online')
  @Roles('partner')
  setOnline(@CurrentUser() user: { sub: string }, @Body() body: { online: boolean }) {
    return this.partnersService.setOnlineStatus(user.sub, body.online);
  }

  @Post('location')
  @Roles('partner')
  updateLocation(
    @CurrentUser() user: { sub: string },
    @Body() body: { lat: number; lng: number; heading?: number }
  ) {
    return this.partnersService.updateLocation(user.sub, body.lat, body.lng, body.heading);
  }

  @Get('jobs/open')
  @Roles('partner')
  getOpenJobs(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getOpenJobs(user.sub);
  }

  @Post('jobs/:bookingId/claim')
  @Roles('partner')
  claimJob(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.claimJob(bookingId, user.sub);
  }

  @Post('jobs/:bookingId/reject')
  @Roles('partner')
  @HttpCode(200)
  rejectJob(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.rejectJob(bookingId, user.sub);
  }

  @Get('jobs/mine')
  @Roles('partner')
  getMyJobs(@CurrentUser() user: { sub: string }, @Query('status') status?: string) {
    return this.partnersService.getMyJobs(user.sub, status);
  }

  @Patch('jobs/:bookingId/on-the-way')
  @Roles('partner')
  markOnTheWay(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.markOnTheWay(bookingId, user.sub);
  }

  @Patch('jobs/:bookingId/arrived')
  @Roles('partner')
  markArrived(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.markArrived(bookingId, user.sub);
  }

  @Post('jobs/:bookingId/before-photos')
  @Roles('partner')
  addBeforePhotos(
    @Param('bookingId') bookingId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { urls: string[] }
  ) {
    return this.partnersService.addBeforePhotos(bookingId, user.sub, body?.urls);
  }

  @Patch('jobs/:bookingId/verify-start')
  @Roles('partner')
  verifyStartOtp(
    @Param('bookingId') bookingId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { otp: string }
  ) {
    return this.partnersService.verifyStartOtp(bookingId, user.sub, body.otp);
  }

  @Post('jobs/:bookingId/collect-payment')
  @Roles('partner')
  @HttpCode(200)
  collectPayment(
    @Param('bookingId') bookingId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { method?: string }
  ) {
    return this.partnersService.collectPayment(bookingId, user.sub, body?.method);
  }

  @Patch('jobs/:bookingId/complete')
  @Roles('partner')
  completeJob(
    @Param('bookingId') bookingId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: any
  ) {
    return this.partnersService.completeJob(bookingId, user.sub, body);
  }

  @Post('jobs/:bookingId/release')
  @Roles('partner')
  @HttpCode(200)
  releaseJob(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }, @Body() body: { reason?: string; note?: string }) {
    return this.partnersService.releaseJob(bookingId, user.sub, body?.reason, body?.note);
  }

  /** What the partner may do about a problem right now: withdraw (and the penalty), the door steps, and the stop reasons. */
  @Get('jobs/:bookingId/problem-info')
  @Roles('partner')
  problemInfo(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.problemInfo(bookingId, user.sub);
  }

  @Post('jobs/:bookingId/door-step')
  @Roles('partner')
  @HttpCode(200)
  doorStep(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }, @Body() body: { step?: string }) {
    return this.partnersService.doorStep(bookingId, user.sub, body?.step);
  }

  @Post('jobs/:bookingId/confirm-time')
  @Roles('partner')
  @HttpCode(200)
  confirmNewTime(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }) {
    return this.partnersService.confirmNewTime(bookingId, user.sub);
  }

  @Post('jobs/:bookingId/customer-not-available')
  @Roles('partner')
  @HttpCode(200)
  customerNotAvailable(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }, @Body() body: { photoUrl?: string }) {
    return this.partnersService.customerNotAvailable(bookingId, user.sub, body?.photoUrl);
  }

  @Post('jobs/:bookingId/stop')
  @Roles('partner')
  @HttpCode(200)
  stopJob(@Param('bookingId') bookingId: string, @CurrentUser() user: { sub: string }, @Body() body: { reason?: string; note?: string }) {
    return this.partnersService.stopJob(bookingId, user.sub, body?.reason, body?.note);
  }

  @Get('earnings')
  @Roles('partner')
  getEarnings(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getEarnings(user.sub);
  }

  @Get('earnings/week')
  @Roles('partner')
  getEarningsWeek(@CurrentUser() user: { sub: string }, @Query('offset') offset?: string, @Query('type') type?: string) {
    return this.partnersService.getEarningsWeek(user.sub, Number(offset ?? 0), type);
  }

  @Get('earnings/jobs')
  @Roles('partner')
  getEarningsJobs(
    @CurrentUser() user: { sub: string },
    @Query('type') type?: string,
    @Query('month') month?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.partnersService.getEarningsJobs(user.sub, { type, month, page: page ? Number(page) : undefined, pageSize: pageSize ? Number(pageSize) : undefined });
  }

  @Get('availability')
  @Roles('partner')
  getAvailability(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getAvailability(user.sub);
  }

  @Put('availability')
  @Roles('partner')
  upsertAvailability(
    @CurrentUser() user: { sub: string },
    @Body() body: { availability: Array<{ day: string; startTime: string; endTime: string }> }
  ) {
    return this.partnersService.upsertAvailability(user.sub, body.availability);
  }

  @Get('documents')
  @Roles('partner')
  getDocuments(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getDocuments(user.sub);
  }

  @Post('documents')
  @Roles('partner')
  uploadDocument(
    @CurrentUser() user: { sub: string },
    @Body() body: { docType: string; fileUrl: string }
  ) {
    return this.partnersService.uploadDocument(user.sub, body.docType, body.fileUrl);
  }

  @Get('tools')
  @Roles('partner')
  listTools(@CurrentUser() user: { sub: string }) {
    return this.partnersService.listTools(user.sub);
  }

  @Post('tools')
  @Roles('partner')
  addTool(@CurrentUser() user: { sub: string }, @Body() body: { url: string }) {
    return this.partnersService.addTool(user.sub, body?.url);
  }

  @Delete('tools/:id')
  @Roles('partner')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeTool(@CurrentUser() user: { sub: string }, @Param('id') id: string) {
    return this.partnersService.removeTool(user.sub, id);
  }

  @Get('reviews')
  @Roles('partner')
  getReviews(@CurrentUser() user: { sub: string }) {
    return this.partnersService.getReviews(user.sub);
  }
}
