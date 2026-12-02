import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service.js';
import { PaymentsController } from './payments.controller.js';
import { RefundApprovalsService } from './refund-approvals.service.js';
import { RazorpayWebhookController } from './razorpay-webhook.controller.js';
import { MapsLocationModule } from '../maps-location/maps-location.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [MapsLocationModule, RealtimeModule, BookingsModule, NotificationsModule],
  providers: [PaymentsService, RefundApprovalsService],
  controllers: [PaymentsController, RazorpayWebhookController],
  exports: [PaymentsService, RefundApprovalsService],
})
export class PaymentsModule {}
