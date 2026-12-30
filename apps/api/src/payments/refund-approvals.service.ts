import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentsService } from './payments.service.js';
import { CancelMoneyService } from '../policy/cancel-money.service.js';
import { refundTimingText } from '../policy/cancellation-policy.js';

export interface Approver { by: string; role: 'admin' | 'staff' }

const rs = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2)}`;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * The team's list of refunds waiting for approval. Approve sends the money back through the payment provider (to the
 * original payment method); a cash customer is paid by UPI by hand and the reference is recorded.
 */
@Injectable()
export class RefundApprovalsService {
  private readonly logger = new Logger(RefundApprovalsService.name);

  constructor(
    private prisma: PrismaService,
    private payments: PaymentsService,
    private notifications: NotificationsService,
    private money: CancelMoneyService
  ) {}

  async list(q: { status?: string; page?: string }) {
    const status = ['pending', 'paid', 'rejected', 'failed'].includes(String(q.status)) ? String(q.status) : undefined;
    const rows = await this.prisma.refundRequest.findMany({
      where: status ? { status } : { status: { not: 'processing' } },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });
    // A payment made twice, or after cancelling, is listed under the booking or order it was for.
    const strayPayments = await this.prisma.payment.findMany({
      where: { id: { in: rows.filter((r) => r.providerPaymentId && r.paymentId).map((r) => r.paymentId!) } },
      select: { id: true, bookingId: true, orderId: true },
    });
    const about = new Map(strayPayments.map((p) => [p.id, p]));
    for (const r of rows) {
      const p = r.providerPaymentId && r.paymentId ? about.get(r.paymentId) : undefined;
      if (p) { r.bookingId ??= p.bookingId; r.orderId ??= p.orderId; }
    }
    const bookings = await this.prisma.booking.findMany({
      where: { id: { in: rows.map((r) => r.bookingId).filter((x): x is string => !!x) } },
      select: { id: true, wpRef: true, type: true, petName: true, scheduledAt: true, total: true, paymentMethod: true, wpSource: true, collectedMethod: true, customer: { select: { phone: true, profile: { select: { firstName: true, lastName: true } } } } },
    });
    const byId = new Map(bookings.map((b) => [b.id, b]));
    // Store orders cancelled by the customer.
    const orders = await this.prisma.storeOrder.findMany({
      where: { id: { in: rows.map((r) => r.orderId).filter((x): x is string => !!x) } },
      select: { id: true, orderNumber: true, total: true, paymentMethod: true, customerName: true, customerPhone: true },
    });
    const orderById = new Map(orders.map((o) => [o.id, o]));
    return {
      pendingCount: await this.prisma.refundRequest.count({ where: { status: 'pending' } }),
      refundDays: refundTimingText(),
      items: rows.map((r) => {
        const b = r.bookingId ? byId.get(r.bookingId) : undefined;
        const o = r.orderId ? orderById.get(r.orderId) : undefined;
        return {
          id: r.id, status: r.status, mode: r.mode, amount: Number(r.amount), amountAsked: Number(r.amountAsked), reason: r.reason,
          // Paid online on the website, not in the app: the team refunds it in Razorpay, the server cannot.
          paidOnWebsite: r.mode === 'cash' && !!b?.wpRef && b.wpSource !== 'App' && !b.collectedMethod,
          note: r.note, upiRef: r.upiRef, failureReason: r.failureReason, decidedBy: r.decidedByName, decidedAt: r.decidedAt, createdAt: r.createdAt,
          booking: b ? { id: b.id, ref: b.wpRef, type: b.type, petName: b.petName, scheduledAt: b.scheduledAt, total: Number(b.total), paymentMethod: b.paymentMethod }
            : o ? { id: o.id, ref: `Order ${o.orderNumber}`, type: 'store order', petName: 'Store order', scheduledAt: null, total: Number(o.total), paymentMethod: o.paymentMethod } : null,
          customer: o ? { name: o.customerName, phone: o.customerPhone } : b ? { name: `${b.customer.profile?.firstName ?? ''} ${b.customer.profile?.lastName ?? ''}`.trim() || 'Customer', phone: b.customer.phone } : null,
        };
      }),
    };
  }

  /** Approve a refund, optionally for a different amount. Online refunds go to the provider. */
  async approve(id: string, by: Approver, input: { amount?: unknown; note?: unknown }) {
    const r = await this.prisma.refundRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Refund not found');
    if (r.mode !== 'online') throw new BadRequestException('This refund is paid by UPI. Record the UPI payment instead.');
    const amount = input.amount === undefined || input.amount === null || input.amount === '' ? Number(r.amount) : round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Enter a refund amount above zero. To refuse the refund, use Reject.');
    // Claim it, so two people approving together send the money once.
    const claimed = await this.prisma.refundRequest.updateMany({ where: { id, status: { in: ['pending', 'failed'] } }, data: { status: 'processing' } });
    if (!claimed.count) throw new ConflictException('This refund was already handled.');
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : null;
    try {
      if (!r.paymentId) throw new BadRequestException('No online payment was found for this booking. Refund it by hand.');
      const kept = r.providerPaymentId ? (await this.prisma.payment.findUnique({ where: { id: r.paymentId }, select: { providerPaymentId: true } }))?.providerPaymentId : null;
      // Paid twice: the second payment goes back and the one we kept is left alone.
      const extra = !!r.providerPaymentId && r.providerPaymentId !== kept;
      if (extra && amount > Number(r.amountAsked)) throw new BadRequestException(`Cannot refund more than was paid (${rs(Number(r.amountAsked))})`);
      const refund = extra ? await this.payments.refundExtra(r.providerPaymentId!, amount) : await this.payments.refund(r.paymentId, amount, r.reason);
      await this.prisma.refundRequest.update({
        where: { id },
        data: { status: 'paid', amount, providerRefundId: refund.providerRefundId, decidedBy: null, decidedByName: by.by, decidedAt: new Date(), note, failureReason: null },
      });
      // Everything paid has gone back: the booking shows as refunded.
      if (r.bookingId && (await this.prisma.payment.findUnique({ where: { id: r.paymentId } }))?.status === 'refunded') {
        await this.prisma.booking.update({ where: { id: r.bookingId }, data: { paymentStatus: 'refunded' } }).catch(() => {});
      }
      if (r.orderId && (await this.prisma.payment.findUnique({ where: { id: r.paymentId } }))?.status === 'refunded') {
        await this.prisma.storeOrder.update({ where: { id: r.orderId }, data: { paymentStatus: 'refunded' } }).catch(() => {});
      }
      await this.notifications.sendPush(r.customerId, {
        title: 'Your refund is on its way',
        body: `${rs(amount)} has been refunded. ${refundTimingText()}`,
        data: { type: 'refund:approved', ...(r.bookingId ? { bookingId: r.bookingId } : {}) },
      }).catch(() => {});
      return { ok: true, amount };
    } catch (e) {
      const msg = (e as Error).message || 'The refund failed';
      this.logger.error(`Refund ${id} failed: ${msg}`);
      await this.prisma.refundRequest.update({ where: { id }, data: { status: 'failed', failureReason: msg.slice(0, 300) } });
      throw e;
    }
  }

  async reject(id: string, by: Approver, input: { note?: unknown }) {
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : '';
    if (!note) throw new BadRequestException('Say why the refund is being rejected.');
    const done = await this.prisma.refundRequest.updateMany({
      where: { id, status: { in: ['pending', 'failed'] } },
      data: { status: 'rejected', note, decidedByName: by.by, decidedAt: new Date() },
    });
    if (!done.count) throw new ConflictException('This refund was already handled.');
    return { ok: true };
  }

  /** A refund the team paid to the customer by UPI (customers who paid cash). */
  async recordUpi(id: string, by: Approver, input: { upiRef?: unknown; note?: unknown; amount?: unknown }) {
    const upiRef = typeof input.upiRef === 'string' ? input.upiRef.trim().slice(0, 60) : '';
    if (upiRef.length < 6) throw new BadRequestException('Enter the UPI reference of the payment you made.');
    const r = await this.prisma.refundRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Refund not found');
    const amount = input.amount === undefined || input.amount === null || input.amount === '' ? Number(r.amount) : round2(Number(input.amount));
    if (!(amount > 0)) throw new BadRequestException('Enter a refund amount above zero.');
    const done = await this.prisma.refundRequest.updateMany({
      where: { id, status: { in: ['pending', 'failed'] } },
      data: { status: 'paid', amount, upiRef, note: typeof input.note === 'string' ? input.note.trim().slice(0, 300) : null, decidedByName: by.by, decidedAt: new Date() },
    });
    if (!done.count) throw new ConflictException('This refund was already handled.');
    await this.notifications.sendPush(r.customerId, {
      title: 'Your refund was sent', body: `${rs(amount)} was sent back to you.`, data: { type: 'refund:approved', ...(r.bookingId ? { bookingId: r.bookingId } : {}) },
    }).catch(() => {});
    return { ok: true, amount };
  }

  // ── Charges ──────────────────────────────────────────────────────────────────────────────────────────────────────

  async fees(q: { status?: string }) {
    const status = ['owed', 'applied', 'kept', 'waived'].includes(String(q.status)) ? String(q.status) : undefined;
    const rows = await this.prisma.customerFee.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 100 });
    const customers = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((f) => f.customerId))] } },
      select: { id: true, phone: true, profile: { select: { firstName: true, lastName: true } } },
    });
    const bookings = await this.prisma.booking.findMany({ where: { id: { in: rows.map((f) => f.bookingId) } }, select: { id: true, wpRef: true, type: true, petName: true } });
    const c = new Map(customers.map((u) => [u.id, u]));
    const b = new Map(bookings.map((x) => [x.id, x]));
    return {
      items: rows.map((f) => ({
        id: f.id, kind: f.kind, amount: Number(f.amount), status: f.status, createdAt: f.createdAt, waivedBy: f.waivedBy, waivedNote: f.waivedNote,
        partnerPay: Number(f.partnerPay), partnerPaid: !!f.partnerPaidAt,
        booking: b.get(f.bookingId) ? { id: f.bookingId, ref: b.get(f.bookingId)!.wpRef, type: b.get(f.bookingId)!.type, petName: b.get(f.bookingId)!.petName } : null,
        customer: c.get(f.customerId) ? { name: `${c.get(f.customerId)!.profile?.firstName ?? ''} ${c.get(f.customerId)!.profile?.lastName ?? ''}`.trim() || 'Customer', phone: c.get(f.customerId)!.phone } : null,
      })),
    };
  }

  async waive(feeId: string, by: Approver, input: { note?: unknown }) {
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (!note) throw new BadRequestException('Say why the charge is being waived.');
    const f = await this.money.waive(feeId, { id: '', name: `${by.by} (${by.role === 'admin' ? 'owner' : 'team'})` }, note);
    if (!f) throw new NotFoundException('Charge not found');
    return { ok: true };
  }
}
