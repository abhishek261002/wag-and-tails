import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { GroomingService } from './grooming.service.js';
import { CurrentUser, Roles } from '../common/decorators.js';
import { RolesGuard } from '../common/roles.guard.js';

@ApiTags('grooming')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('grooming')
export class GroomingController {
  constructor(private groomingService: GroomingService) {}

  @Get('packages')
  @Roles('customer', 'partner', 'staff', 'admin')
  getPackages(@CurrentUser() user: { sub: string; role: string }, @Query('petId') petId?: string, @Query('city') city?: string) {
    // "Previously booked" only means something for a customer; a malformed petId is ignored rather than failing the list.
    const pet = petId && /^[0-9a-f-]{36}$/i.test(petId) ? petId : undefined;
    return this.groomingService.getPackages(user.role === 'customer' ? user.sub : undefined, pet, city?.slice(0, 80));
  }

  @Get('packages/:id')
  @Roles('customer', 'partner', 'staff', 'admin')
  getPackage(@Param('id') id: string) { return this.groomingService.getPackage(id); }

  @Get('add-ons')
  @Roles('customer', 'partner', 'staff', 'admin')
  getAddOns() { return this.groomingService.getAddOns(); }

  @Get('slots')
  @Roles('customer', 'staff', 'admin')
  getSlots(
    @Query('packageId') packageId: string,
    @Query('date') date: string,
    @Query('addressId') addressId: string,
    @Query('cityId') cityId?: string,
    @Query('bookingId') bookingId?: string,
    @Query('taken') taken?: string
  ) {
    // `taken=1`: the times already booked as well, so the app can show them greyed out.
    if (taken === '1') return this.groomingService.getDaySlots(packageId, date, addressId, cityId, bookingId);
    return this.groomingService.getAvailableSlots(packageId, date, addressId, cityId, bookingId);
  }

  @Post('packages')
  @Roles('admin')
  createPackage(@Body() body: any) { return this.groomingService.createPackage(body); }

  @Patch('packages/:id')
  @Roles('admin')
  updatePackage(@Param('id') id: string, @Body() body: any) {
    return this.groomingService.updatePackage(id, body);
  }

  @Post('add-ons')
  @Roles('admin')
  createAddOn(@Body() body: any) { return this.groomingService.createAddOn(body); }

  @Patch('add-ons/:id')
  @Roles('admin')
  updateAddOn(@Param('id') id: string, @Body() body: any) {
    return this.groomingService.updateAddOn(id, body);
  }
}
