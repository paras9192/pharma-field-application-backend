import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateVisitDto } from './dto/create-visit.dto';
import { UpdateVisitDto } from './dto/update-visit.dto';
import { PaginationDto, paginate, buildPaginatedResponse } from '../../common/dto/pagination.dto';
import { Role, isMrRole } from '../../common/enums/role.enum';
import { MailService } from '../../mail/mail.service';
import { S3Service } from '../../common/s3/s3.service';
import { NotificationsService } from '../notifications/notifications.service';

const VISIT_INCLUDE = {
  user: { select: { id: true, name: true, employeeCode: true } },
  doctor: { select: { id: true, name: true, specialization: true, email: true, clinicName: true } },
  chemist: { select: { id: true, shopName: true, ownerName: true } },
  territory: { select: { id: true, name: true } },
  products: true,
  images: {
    select: { id: true, url: true, filename: true, createdAt: true,
      uploadedBy: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
  gifts: true,
  bookings: {
    include: { product: { select: { id: true, name: true, productCode: true } } },
  },
};

@Injectable()
export class VisitsService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private s3: S3Service,
    private notifications: NotificationsService,
  ) {}

  async create(userId: string, dto: CreateVisitDto) {
    if (dto.visitType === 'DOCTOR' && !dto.doctorId) {
      throw new BadRequestException('doctorId is required for doctor visits');
    }
    if (dto.visitType === 'CHEMIST' && !dto.chemistId) {
      throw new BadRequestException('chemistId is required for chemist visits');
    }

    const { products, gifts, bookings, visitDate, followUpDate, lat, lng, territoryId, locationCapturedAt, ...rest } = dto;

    const visit = await this.prisma.visit.create({
      data: {
        ...rest,
        userId,
        visitDate: new Date(visitDate),
        visitTime: new Date(),
        followUpDate: followUpDate ? new Date(followUpDate) : undefined,
        lat: lat ?? undefined,
        lng: lng ?? undefined,
        territoryId: territoryId ?? undefined,
        locationCapturedAt: locationCapturedAt ? new Date(locationCapturedAt) : undefined,
        products: products?.length ? { create: products } : undefined,
        gifts: gifts?.length ? { create: gifts } : undefined,
        bookings: bookings?.length ? { create: bookings } : undefined,
      },
      include: VISIT_INCLUDE,
    });

    this.mail.notifyVisit(visit);
    if (visit.visitType === 'DOCTOR') {
      this.mail.notifyDoctor(visit);
    }
    this.notifyGiftsAndBookings(visit);
    return visit;
  }

  private notifyGiftsAndBookings(visit: any) {
    const partyName = visit.doctor?.name ?? visit.chemist?.shopName ?? 'a party';
    const repName = visit.user?.name ?? 'A rep';

    for (const gift of visit.gifts ?? []) {
      this.notifications.notifyAdmins(
        `🎁 Gift Given — ${partyName}`,
        `${repName} gave "${gift.productName}" (₹${gift.amount}) to ${partyName}`,
        'GIFT_GIVEN',
        { visitId: visit.id, giftId: gift.id, amount: gift.amount, productName: gift.productName },
      );
    }

    for (const booking of visit.bookings ?? []) {
      this.notifications.notifyAdmins(
        `📦 Booking Recorded — ${partyName}`,
        `${repName} booked ${booking.quantity} x ${booking.product?.name ?? 'product'} (expected ₹${booking.expectedAmount}) from ${partyName}`,
        'BOOKING_CREATED',
        {
          visitId: visit.id,
          bookingId: booking.id,
          productId: booking.productId,
          quantity: booking.quantity,
          expectedAmount: booking.expectedAmount,
        },
      );
    }
  }

  async findAll(
    query: PaginationDto & {
      userId?: string;
      visitType?: string;
      from?: string;
      to?: string;
      territoryId?: number;
      followUpPending?: string;
    },
    currentUser: any,
  ) {
    const { page = 1, limit = 20, search, visitType, from, to, territoryId, followUpPending } = query;
    const { skip, take } = paginate(page, limit);

    const where: any = {};

    if (isMrRole(currentUser.role.name) || currentUser.role.name === Role.SALES_PERSON) {
      where.userId = currentUser.id;
    } else if (query.userId) {
      where.userId = query.userId;
    }

    if (visitType) where.visitType = visitType;
    if (territoryId) where.territoryId = Number(territoryId);

    if (from || to) {
      where.visitDate = {};
      if (from) where.visitDate.gte = new Date(from.split('T')[0] + 'T00:00:00.000Z');
      if (to) where.visitDate.lte = new Date(to.split('T')[0] + 'T00:00:00.000Z');
    }

    if (followUpPending === 'true') {
      where.followUpDate = { lte: new Date() };
      where.followUpDone = false;
    }

    if (search) {
      where.OR = [
        { doctor: { name: { contains: search, mode: 'insensitive' } } },
        { chemist: { shopName: { contains: search, mode: 'insensitive' } } },
        { notes: { contains: search, mode: 'insensitive' } },
        { purpose: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.visit.findMany({
        where,
        skip,
        take,
        include: VISIT_INCLUDE,
        orderBy: { visitDate: 'desc' },
      }),
      this.prisma.visit.count({ where }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  async findOne(id: string, currentUser: any) {
    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: VISIT_INCLUDE,
    });
    if (!visit) throw new NotFoundException('Visit not found');

    if (
      (isMrRole(currentUser.role.name) || currentUser.role.name === Role.SALES_PERSON) &&
      visit.userId !== currentUser.id
    ) {
      throw new ForbiddenException('Access denied');
    }

    return visit;
  }

  async update(id: string, dto: UpdateVisitDto, currentUser: any) {
    const visit = await this.findOne(id, currentUser);

    if (
      (isMrRole(currentUser.role.name) || currentUser.role.name === Role.SALES_PERSON) &&
      visit.userId !== currentUser.id
    ) {
      throw new ForbiddenException('Cannot update another user\'s visit');
    }

    const { products, gifts, bookings, followUpDate, ...rest } = dto;

    if (products !== undefined) {
      await this.prisma.visitProduct.deleteMany({ where: { visitId: id } });
    }
    if (gifts !== undefined) {
      await this.prisma.visitGift.deleteMany({ where: { visitId: id } });
    }
    if (bookings !== undefined) {
      await this.prisma.visitBooking.deleteMany({ where: { visitId: id } });
    }

    const updated = await this.prisma.visit.update({
      where: { id },
      data: {
        ...rest,
        followUpDate: followUpDate ? new Date(followUpDate) : undefined,
        products: products !== undefined ? { create: products } : undefined,
        gifts: gifts !== undefined ? { create: gifts } : undefined,
        bookings: bookings !== undefined ? { create: bookings } : undefined,
      },
      include: VISIT_INCLUDE,
    });

    if (gifts?.length || bookings?.length) {
      this.notifyGiftsAndBookings(updated);
    }
    return updated;
  }

  async getPendingFollowUps(currentUser: any) {
    const where: any = {
      followUpDate: { lte: new Date() },
      followUpDone: false,
    };

    if (isMrRole(currentUser.role.name) || currentUser.role.name === Role.SALES_PERSON) {
      where.userId = currentUser.id;
    }

    return this.prisma.visit.findMany({
      where,
      include: VISIT_INCLUDE,
      orderBy: { followUpDate: 'asc' },
    });
  }

  async markFollowUpDone(id: string, currentUser: any) {
    await this.findOne(id, currentUser);
    return this.prisma.visit.update({
      where: { id },
      data: { followUpDone: true },
      include: VISIT_INCLUDE,
    });
  }

  async uploadImages(id: string, files: Array<{ path: string; filename: string }>, currentUser: any) {
    await this.findOne(id, currentUser);

    await this.prisma.visitImage.createMany({
      data: files.map((f) => ({
        visitId: id,
        url: f.path,
        filename: f.filename,
        uploadedById: currentUser.id,
      })),
    });

    return this.prisma.visit.findUnique({ where: { id }, include: VISIT_INCLUDE });
  }

  async deleteImage(visitId: string, imageId: number, currentUser: any) {
    await this.findOne(visitId, currentUser);

    const image = await this.prisma.visitImage.findFirst({ where: { id: imageId, visitId } });
    if (!image) throw new NotFoundException('Image not found on this visit');

    if (isMrRole(currentUser.role.name) || currentUser.role.name === Role.SALES_PERSON) {
      if (image.uploadedById !== currentUser.id) {
        throw new ForbiddenException('You can only delete images you uploaded');
      }
    }

    await this.s3.deleteObject(image.url).catch(() => {});
    await this.prisma.visitImage.delete({ where: { id: imageId } });
    return { message: 'Image deleted' };
  }
}
