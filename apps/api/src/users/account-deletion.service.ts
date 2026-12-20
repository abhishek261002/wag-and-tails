import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service.js';
import { WpOutboxService } from '../wp/wp-outbox.service.js';
import { toAppPhone, toPluginPhone } from '../wp/wp-link.js';

// "Delete my account" (customer app and website). Google Play requires it for apps with sign-up.
//  - The person is removed: phone, email, name, photos, pets and their health records, addresses, messages, tickets,
//    Dr Woof chats, insurance requests, sign-ins. The phone number can be used to sign up again, as a new customer.
//  - Booking, order and payment records stay, as tax law and refunds need them. They point to an account with no name.
//  - It is refused while a visit or a delivery is still under way: the partner needs the customer's details for it.

/** Nothing more will happen on a booking in one of these states. */
const FINISHED = ['draft', 'pending_payment', 'completed', 'cancelled', 'refunded', 'expired'] as const;
const OPEN_ORDERS = ['placed', 'packed', 'out_for_delivery'] as const;
const GONE = 'Deleted customer';

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);
  private readonly uploads = path.resolve(process.env['STORAGE_LOCAL_PATH'] ?? './uploads');

  constructor(private prisma: PrismaService, private outbox: WpOutboxService) {}

  /** What has to finish (or be cancelled) first. */
  async blockers(userId: string) {
    const [bookings, orders] = await Promise.all([
      this.prisma.booking.count({ where: { customerId: userId, status: { notIn: [...FINISHED] } } }),
      this.prisma.storeOrder.count({ where: { userId, status: { in: [...OPEN_ORDERS] } } }),
    ]);
    return { bookings, orders, canDelete: bookings + orders === 0 };
  }

  /** From the website: the plugin has checked who is logged in and sends the phone number. No app account is fine. */
  async deleteByPhone(rawPhone: string) {
    const phone = toAppPhone(rawPhone);
    if (!phone) throw new BadRequestException('A valid phone is required');
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true, role: true } });
    if (!user) return { deleted: true };
    if (user.role !== 'customer') throw new BadRequestException('Only customer accounts can be deleted here');
    return this.deleteAccount(user.id, 'website');
  }

  async deleteAccount(userId: string, from: 'app' | 'website') {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, phone: true, isActive: true } });
    if (!user || !user.isActive) throw new NotFoundException('Account not found');
    if (user.role !== 'customer') throw new BadRequestException('Only customer accounts can be deleted here');
    const open = await this.blockers(userId);
    if (!open.canDelete) {
      const what = [open.bookings ? 'a booking' : '', open.orders ? 'a store order' : ''].filter(Boolean).join(' and ');
      throw new ConflictException({ code: 'ACCOUNT_BUSY', message: `You still have ${what} in progress. Cancel it or wait until it is finished, then delete your account.` });
    }

    const pets = (await this.prisma.pet.findMany({ where: { customerId: userId }, select: { id: true } })).map((p) => p.id);
    // Only what the customer uploaded. Before and after photos belong to the partner's record of the job.
    const files = await this.prisma.uploadedFile.findMany({ where: { uploadedBy: userId }, select: { url: true } });
    const tickets = (await this.prisma.supportTicket.findMany({ where: { userId }, select: { id: true } })).map((t) => t.id);

    await this.prisma.$transaction([
      // The account itself. Inactive means every sign-in still open on a phone stops working at once.
      this.prisma.user.update({ where: { id: userId }, data: { phone: `deleted:${userId}`, email: null, passwordHash: null, isActive: false } }),
      this.prisma.userProfile.updateMany({ where: { userId }, data: { firstName: 'Deleted', lastName: 'customer', dateOfBirth: null, avatarUrl: null } }),
      this.prisma.customerProfile.updateMany({ where: { userId }, data: { city: null, walletBalance: 0 } }),
      this.prisma.otpToken.deleteMany({ where: { phone: user.phone } }),
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
      this.prisma.pushToken.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({ where: { userId } }),
      this.prisma.notificationPreference.deleteMany({ where: { userId } }),
      this.prisma.cart.deleteMany({ where: { userId } }),
      this.prisma.aiChatMessage.deleteMany({ where: { session: { customerId: userId } } }),
      this.prisma.aiChatSession.deleteMany({ where: { customerId: userId } }),
      this.prisma.petInsuranceRequest.deleteMany({ where: { customerId: userId } }),
      // Pets and addresses that past bookings point to are emptied rather than removed.
      this.prisma.petCareNote.deleteMany({ where: { petId: { in: pets } } }),
      this.prisma.petMedicalRecord.deleteMany({ where: { petId: { in: pets } } }),
      this.prisma.petVaccination.deleteMany({ where: { petId: { in: pets } } }),
      this.prisma.pet.updateMany({
        where: { customerId: userId },
        data: { name: 'Deleted pet', dateOfBirth: null, weightKg: null, temperament: null, allergies: null, avatarUrl: null, vetDoctorName: null, vetClinic: null, vetPhone: null, microchip: null, isActive: false },
      }),
      this.prisma.address.updateMany({ where: { userId }, data: { label: 'Deleted', line1: 'Deleted', line2: null, lat: 0, lng: 0, isActive: false, isDefault: false } }),
      this.prisma.booking.updateMany({ where: { customerId: userId }, data: { notes: null, petCareNotes: null } }),
      this.prisma.message.updateMany({ where: { senderId: userId }, data: { content: 'Message deleted', senderName: GONE, attachmentUrl: null, attachmentType: null } }),
      this.prisma.supportTicket.updateMany({ where: { id: { in: tickets } }, data: { subject: 'Deleted', description: 'Deleted by the customer', status: 'closed' } }),
      // The stars stay (they are the partner's rating), the words and the name go.
      this.prisma.review.updateMany({ where: { reviewerId: userId }, data: { reviewerName: GONE, comment: null } }),
      this.prisma.uploadedFile.deleteMany({ where: { uploadedBy: userId } }),
      this.prisma.auditLog.create({ data: { userId, userRole: 'customer', action: 'account_deleted', entity: 'user', entityId: userId, changes: { from } } }),
    ]);

    for (const f of files) {
      const file = path.resolve(this.uploads, path.basename(f.url));
      try { fs.unlinkSync(file); } catch { /* already gone */ }
    }
    // The website keeps its own copy of the customer. The queue retries until it has been told.
    if (from === 'app') {
      await this.outbox.enqueue('customer_delete', `customer-delete:${userId}`, { path: 'customer/delete', body: { phone: toPluginPhone(user.phone) } });
    }
    this.logger.log(`Customer account ${userId} deleted (${from})`);
    return { deleted: true };
  }
}
