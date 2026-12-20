import { Controller, Get, Patch, Post, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import { BadRequestException } from '@nestjs/common';
import { CurrentUser, Roles } from '../common/decorators.js';
import { RolesGuard } from '../common/roles.guard.js';
import { AccountDeletionService } from './account-deletion.service.js';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService, private deletion: AccountDeletionService) {}

  @Get('me')
  getProfile(@CurrentUser() user: { sub: string }) {
    return this.usersService.getProfile(user.sub);
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: { sub: string }, @Body() body: any) {
    return this.usersService.updateProfile(user.sub, body);
  }

  /** Whether the account can be deleted now, and what has to finish first. */
  @Get('me/deletion')
  @UseGuards(RolesGuard)
  @Roles('customer')
  deletionCheck(@CurrentUser() user: { sub: string }) {
    return this.deletion.blockers(user.sub);
  }

  /** Deletes the signed-in customer's account for good. The app asks for the word DELETE first. */
  @Post('me/deletion')
  @UseGuards(RolesGuard)
  @Roles('customer')
  deleteAccount(@CurrentUser() user: { sub: string }, @Body() body: { confirm?: unknown }) {
    if (body?.confirm !== 'DELETE') throw new BadRequestException('Type DELETE to confirm');
    return this.deletion.deleteAccount(user.sub, 'app');
  }

  @Post('me/addresses')
  addAddress(@CurrentUser() user: { sub: string }, @Body() body: any) {
    return this.usersService.addAddress(user.sub, body);
  }

  @Patch('me/addresses/:id')
  updateAddress(
    @CurrentUser() user: { sub: string },
    @Param('id') id: string,
    @Body() body: any
  ) {
    return this.usersService.updateAddress(id, user.sub, body);
  }

  @Delete('me/addresses/:id')
  deleteAddress(@CurrentUser() user: { sub: string }, @Param('id') id: string) {
    return this.usersService.deleteAddress(id, user.sub);
  }

  @Get('me/wallet')
  getWallet(@CurrentUser() user: { sub: string }) {
    return this.usersService.getWallet(user.sub);
  }
}
