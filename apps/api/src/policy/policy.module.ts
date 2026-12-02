import { Global, Module } from '@nestjs/common';
import { CancelMoneyService } from './cancel-money.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

// What happens to money when a booking is cancelled. Global so bookings, the website link and the panel all share it.
@Global()
@Module({
  imports: [NotificationsModule],
  providers: [CancelMoneyService],
  exports: [CancelMoneyService],
})
export class PolicyModule {}
