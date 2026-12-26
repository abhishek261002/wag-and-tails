import {
  Controller, Get, Post, Patch, Param, Body, Query, UseGuards, HttpCode, HttpStatus
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from './bookings.service.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { RolesGuard } from '../common/roles.guard.js';
import { parsePagination } from '../common/pagination.js';

@ApiTags('bookings')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('bookings')
export class BookingsController {
  constructor(private bookingsService: BookingsService) {}

  @Get()
  @Roles('customer', 'staff', 'admin')
  list(@CurrentUser() user: { sub: string; role: string }, @Query() query: any) {
    const filters = parsePagination(query);
    if (user.role === 'customer') {
      return this.bookingsService.listByCustomer(user.sub, filters);
    }
    return this.bookingsService.listAll(filters);
  }

  @Get('partner-options')
  @Roles('customer')
  partnerOptions(@CurrentUser() user: { sub: string }, @Query() query: { type?: string; petId?: string; addressId?: string; cityId?: string; at?: string; minutes?: string; packageId?: string }) {
    return this.bookingsService.getPartnerOptions(user.sub, query);
  }

  @Get(':id')
  @Roles('customer', 'partner', 'staff', 'admin')
  get(@Param('id') id: string, @CurrentUser() user: { sub: string; role: string }) {
    return this.bookingsService.getById(id, user.sub, user.role);
  }

  @Get(':id/route')
  @Roles('customer', 'partner')
  route(@Param('id') id: string, @CurrentUser() user: { sub: string; role: string }, @Query() q: { fromLat?: string; fromLng?: string }) {
    return this.bookingsService.getRoute(id, user, q);
  }

  @Get(':id/history')
  @Roles('customer', 'partner', 'staff', 'admin')
  getHistory(@Param('id') id: string, @CurrentUser() user: { sub: string; role: string }) {
    return this.bookingsService.getHistory(id, user.sub, user.role);
  }

  @Post('grooming')
  @Roles('customer')
  createGrooming(@CurrentUser() user: { sub: string }, @Body() body: any) {
    return this.bookingsService.createGroomingBooking(user.sub, body);
  }

  @Post('walking')
  @Roles('customer')
  createWalking(@CurrentUser() user: { sub: string }, @Body() body: any) {
    return this.bookingsService.createWalkingBooking(user.sub, body);
  }

  @Post(':id/redispatch')
  @Roles('customer')
  @HttpCode(HttpStatus.OK)
  redispatch(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { assignmentMode?: string; requestedPartnerId?: string }
  ) {
    return this.bookingsService.redispatch(id, user.sub, body);
  }

  @Patch(':id/reschedule')
  @Roles('customer', 'staff', 'admin')
  reschedule(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { scheduledAt: string; reason?: string }
  ) {
    return this.bookingsService.reschedule(id, user.sub, body.scheduledAt, body.reason);
  }

  @Get(':id/review')
  @Roles('customer')
  getReview(@Param('id') id: string, @CurrentUser() user: { sub: string }) {
    return this.bookingsService.getReview(id, user.sub);
  }

  @Post(':id/review')
  @Roles('customer')
  addReview(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
    @Body() body: { rating?: number; comment?: string }
  ) {
    return this.bookingsService.addReview(id, user.sub, body);
  }

  /** What cancelling or moving this booking costs right now: the numbers and the words for the customer's cancel drawer. */
  @Get(':id/cancel-quote')
  @Roles('customer')
  cancelQuote(@Param('id') id: string, @CurrentUser() user: { sub: string }) {
    return this.bookingsService.cancelQuote(id, user.sub);
  }

  /** Where the money stands on a cancelled booking: the refund and any charge. */
  @Get(':id/money')
  @Roles('customer')
  money(@Param('id') id: string, @CurrentUser() user: { sub: string }) {
    return this.bookingsService.moneyStatus(id, user.sub);
  }

  /** After the groomer withdrew: the customer's choice (find someone else, a new time, or cancel with a full refund). */
  @Post(':id/withdrawal-choice')
  @Roles('customer')
  @HttpCode(HttpStatus.OK)
  withdrawalChoice(@Param('id') id: string, @CurrentUser() user: { sub: string }, @Body() body: { choice?: string }) {
    return this.bookingsService.chooseAfterWithdrawal(id, user.sub, body?.choice);
  }

  @Patch(':id/cancel')
  @Roles('customer', 'staff', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string; role: string },
    @Body() body: { reason?: string }
  ) {
    return this.bookingsService.cancel(id, user.sub, user.role, body.reason);
  }
}
