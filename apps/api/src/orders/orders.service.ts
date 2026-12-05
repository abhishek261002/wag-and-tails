import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStatus, Prisma } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { WpOutboxService } from '../wp/wp-outbox.service.js';
import { cancelOrder, refundTimingText } from '../policy/cancellation-policy.js';

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService, private realtime: RealtimeGateway, private outbox: WpOutboxService) {}

  /** What cancelling this order would do, for the app's cancel drawer (11.1 to 11.3). */
  async cancelQuote(orderId: string, userId: string) {
    const o = await this.prisma.storeOrder.findFirst({ where: { id: orderId, userId } });
    if (!o) throw new NotFoundException('Order not found');
    const d = cancelOrder({ status: o.status, paidOnline: o.paymentMethod !== 'cod' && o.paymentStatus === 'paid', paid: Number(o.total) });
    const paid = o.paymentMethod !== 'cod' && o.paymentStatus === 'paid' ? Number(o.total) : 0;
    const money = (n: number) => `₹${Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2)}`;
    // The same shape as a booking's cancel quote, so the app's cancel drawer shows it unchanged.
    return {
      outcome: d.allowed ? 'free' : 'not_allowed', canCancel: d.allowed, fee: 0, refund: d.refund, paid, feeOnNextBooking: false,
      couponBack: false, couponCode: null, pointsBack: false, partnerLate: false,
      headline: d.allowed ? 'Free cancellation' : 'This order can no longer be cancelled',
      body: d.allowed ? 'Your order has not been dispatched yet, so the whole order is cancelled and there is no charge.' : d.reason + ' Please call or message our team if you need help.',
      refundNote: d.needsApproval ? `Our team approves each refund first. ${refundTimingText()}` : null,
      reasons: ['Ordered by mistake', 'Found a better price', 'Delivery is too late', 'Changed my mind', 'Other'],
      lines: d.allowed && paid > 0 ? [{ label: 'Paid online', value: money(paid) }, { label: 'You get back', value: money(d.refund), kind: 'back' as const }] : [],
      notes: [],
      reschedule: { outcome: 'not_allowed' as const, hours: 0 }, rescheduleBody: '',
    };
  }

  /** The customer cancels a whole order until it is dispatched. A paid order goes to the refund approval list. */
  async cancelByCustomer(orderId: string, userId: string, reasonIn: unknown) {
    const reason = typeof reasonIn === 'string' ? reasonIn.trim().slice(0, 200) : '';
    if (!reason) throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Please tell us why you are cancelling.' });
    const o = await this.prisma.storeOrder.findFirst({ where: { id: orderId, userId }, include: { payment: true } });
    if (!o) throw new NotFoundException('Order not found');
    const paidOnline = o.paymentMethod !== 'cod' && o.paymentStatus === 'paid';
    const d = cancelOrder({ status: o.status, paidOnline, paid: Number(o.total) });
    if (!d.allowed) throw new ConflictException({ code: 'ORDER_DISPATCHED', message: d.reason });
    const done = await this.prisma.storeOrder.updateMany({ where: { id: orderId, status: { in: ['placed', 'packed'] } }, data: { status: 'cancelled', cancelReason: reason, cancelledAt: new Date() } });
    if (!done.count) throw new ConflictException({ code: 'ORDER_DISPATCHED', message: 'This order has just been dispatched, so it cannot be cancelled.' });
    if (d.needsApproval && d.refund > 0) {
      await this.prisma.refundRequest.upsert({
        where: { orderId },
        create: { orderId, customerId: userId, paymentId: o.payment?.id ?? null, mode: 'online', amount: d.refund, amountAsked: d.refund, reason: `Order ${o.orderNumber} cancelled: ${reason}`.slice(0, 300) },
        update: {},
      });
    }
    // WooCommerce is where the order is handled, so it must be cancelled there too (through the outbox, so it is never lost).
    if (o.wcOrderId) await this.outbox.enqueue('order', `order:${orderId}:cancel`, { path: `store/orders/${o.wcOrderId}/cancel`, body: { reason: `Cancelled by the customer: ${reason}`, force: true } });
    this.realtime.emitToRole('staff', 'order:cancelled', { orderId, orderNumber: o.orderNumber });
    await this.notifications.sendPush(userId, {
      title: `Order ${o.orderNumber} cancelled`,
      body: d.needsApproval ? `Your refund of ₹${d.refund} is waiting for our team's approval. ${refundTimingText()}` : 'Your order was cancelled. Nothing was charged.',
      data: { orderId },
    }, { type: 'order_status' }).catch(() => undefined);
    return { cancelled: true, refund: d.refund, needsApproval: d.needsApproval, timing: d.needsApproval ? refundTimingText() : null };
  }

  /** How many cash-on-delivery orders this customer refused. */
  async refusedCount(userId: string) {
    return this.prisma.storeOrder.count({ where: { userId, paymentMethod: 'cod', refusedAt: { not: null } } });
  }

  async listByUser(userId: string) {
    return this.prisma.storeOrder.findMany({
      where: { userId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(orderId: string, requesterId: string, requesterRole: string) {
    const order = await this.prisma.storeOrder.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    // Staff and admin can open any order; everyone else (customers and partners who shop) only their own.
    if (requesterRole !== 'staff' && requesterRole !== 'admin' && order.userId !== requesterId) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async listAll(filters: { status?: string; page?: number; pageSize?: number } = {}) {
    const { status, page = 1, pageSize = 20 } = filters;
    const skip = (page - 1) * pageSize;
    const where: Prisma.StoreOrderWhereInput = status ? { status: status as OrderStatus } : {};

    const [data, total] = await Promise.all([
      this.prisma.storeOrder.findMany({
        where,
        skip,
        take: pageSize,
        include: { items: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.storeOrder.count({ where }),
    ]);

    return { data, total, page, pageSize };
  }

  async markPacked(orderId: string, staffId: string) {
    return this.prisma.storeOrder.update({
      where: { id: orderId },
      data: { status: 'packed', packedAt: new Date() },
    });
  }

  async updateStatus(orderId: string, status: string) {
    return this.prisma.storeOrder.update({
      where: { id: orderId },
      data: {
        status: status as OrderStatus,
        ...(status === 'packed' ? { packedAt: new Date() } : {}),
        ...(status === 'out_for_delivery' ? { shippedAt: new Date() } : {}),
        ...(status === 'delivered' ? { deliveredAt: new Date() } : {}),
      },
    });
  }
}
