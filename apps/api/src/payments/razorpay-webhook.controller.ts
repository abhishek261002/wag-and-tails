import { BadRequestException, Controller, HttpCode, Logger, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { PaymentsService } from './payments.service.js';

// Razorpay calls this by itself, so there is no login: the signature on the exact bytes it sent is the proof.
// Set the address in the Razorpay dashboard (Settings, Webhooks) to https://<api host>/api/v1/webhooks/razorpay, with the
// events payment.captured, order.paid, refund.processed and refund.failed, and put the same secret in RAZORPAY_WEBHOOK_SECRET.
@ApiExcludeController()
@SkipThrottle()
@Controller('webhooks')
export class RazorpayWebhookController {
  private readonly logger = new Logger(RazorpayWebhookController.name);

  constructor(private payments: PaymentsService) {}

  @Post('razorpay')
  @HttpCode(200)
  async razorpay(@Req() req: any) {
    if (!this.payments.webhookEnabled) throw new ServiceUnavailableException('Razorpay webhook is not switched on');
    const raw = req.rawBody ? Buffer.from(req.rawBody).toString('utf8') : '';
    const sig = String(req.headers?.['x-razorpay-signature'] ?? '');
    if (!this.payments.verifyWebhookSignature(raw, sig)) throw new BadRequestException('Invalid signature');
    let ev: unknown;
    try { ev = JSON.parse(raw); } catch { throw new BadRequestException('Invalid body'); }
    try {
      const r = await this.payments.handleWebhookEvent(ev);
      this.logger.log(`Razorpay ${(ev as any)?.event}: ${r.handled}`);
      return { ok: true, ...r };
    } catch (e) {
      // A failure here makes Razorpay try again later, which is what we want.
      this.logger.error(`Razorpay ${(ev as any)?.event} failed: ${(e as Error).message}`);
      throw e;
    }
  }
}
