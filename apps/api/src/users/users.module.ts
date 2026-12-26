import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';
import { DeleteAccountPageController } from './delete-account-page.controller.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { WpModule } from '../wp/wp.module.js';
import { MapsLocationModule } from '../maps-location/maps-location.module.js';

@Module({
  imports: [MapsLocationModule],
  providers: [UsersService, AccountDeletionService],
  controllers: [UsersController, DeleteAccountPageController],
  exports: [UsersService, AccountDeletionService],
})
export class UsersModule {}
