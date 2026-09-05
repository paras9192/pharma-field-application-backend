import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaginationDto, paginate, buildPaginatedResponse } from '../../common/dto/pagination.dto';
import { CreateIncentivePayoutDto } from './dto/create-incentive-payout.dto';

const DEFAULT_PAYMENT_COLLECTION_RATE = 0.5;

@Injectable()
export class IncentivesService {
  private readonly logger = new Logger(IncentivesService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private mail: MailService,
    private notifications: NotificationsService,
  ) {}

  private getPaymentCollectionRate(): number {
    const configured = Number(this.config.get('INCENTIVE_PAYMENT_COLLECTION_RATE'));
    return Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_PAYMENT_COLLECTION_RATE;
  }

  /**
   * Credits whoever collected a payment — any role — into their incentive wallet.
   * Must run inside the same DB transaction as the payment capture (pass `tx`)
   * so a failed capture can never leave a dangling wallet credit, and a failed
   * wallet credit rolls back the capture rather than silently under-crediting.
   */
  async recordPaymentIncentive(
    payment: { id: string; amount: number; collectedAt: Date },
    collector: { id: string },
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const rate = this.getPaymentCollectionRate();
    const amount = Math.round(payment.amount * (rate / 100) * 100) / 100;

    await tx.incentiveTransaction.create({
      data: {
        userId: collector.id,
        sourceType: 'PAYMENT_COLLECTED',
        paymentId: payment.id,
        baseAmount: payment.amount,
        rate,
        amount,
        month: payment.collectedAt.getMonth() + 1,
        year: payment.collectedAt.getFullYear(),
      },
    });
  }

  private async getTotalEarned(userId: string): Promise<number> {
    const agg = await this.prisma.incentiveTransaction.aggregate({
      where: { userId },
      _sum: { amount: true },
    });
    return Number(agg._sum.amount ?? 0);
  }

  private async getTotalPaidOut(userId: string): Promise<number> {
    const agg = await this.prisma.incentivePayout.aggregate({
      where: { userId },
      _sum: { amount: true },
    });
    return Number(agg._sum.amount ?? 0);
  }

  async getAvailableBalance(userId: string): Promise<number> {
    const [earned, paidOut] = await Promise.all([this.getTotalEarned(userId), this.getTotalPaidOut(userId)]);
    return Math.round((earned - paidOut) * 100) / 100;
  }

  async getWallet(userId: string) {
    const [totalAgg, totalPaidOut, monthly] = await Promise.all([
      this.prisma.incentiveTransaction.aggregate({
        where: { userId },
        _sum: { amount: true },
        _count: { id: true },
      }),
      this.getTotalPaidOut(userId),
      this.prisma.incentiveTransaction.groupBy({
        by: ['year', 'month'],
        where: { userId },
        _sum: { amount: true, baseAmount: true },
        _count: { id: true },
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
      }),
    ]);

    const now = new Date();
    const currentMonth = monthly.find((m) => m.year === now.getFullYear() && m.month === now.getMonth() + 1);
    const totalEarned = Number(totalAgg._sum.amount ?? 0);

    return {
      rate: this.getPaymentCollectionRate(),
      totalEarned,
      totalPaidOut,
      availableBalance: Math.round((totalEarned - totalPaidOut) * 100) / 100,
      totalTransactions: totalAgg._count.id,
      currentMonthEarned: currentMonth?._sum.amount ?? 0,
      monthly: monthly.map((m) => ({
        year: m.year,
        month: m.month,
        earned: m._sum.amount ?? 0,
        baseCollected: m._sum.baseAmount ?? 0,
        transactions: m._count.id,
      })),
    };
  }

  /** Admin dashboard: every employee's wallet at a glance, with search/role filters. */
  async listWallets(query: PaginationDto & { role?: string }) {
    const { page = 1, limit = 20, search, role } = query;
    const { skip, take } = paginate(page, limit);

    const where: any = {};
    if (role) where.role = { name: role };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        select: {
          id: true,
          name: true,
          email: true,
          employeeCode: true,
          isActive: true,
          role: { select: { name: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const userIds = users.map((u) => u.id);

    const [earnedAgg, paidAgg] = await Promise.all([
      this.prisma.incentiveTransaction.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      this.prisma.incentivePayout.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds } },
        _sum: { amount: true },
      }),
    ]);

    const earnedMap = new Map(earnedAgg.map((e) => [e.userId, { earned: Number(e._sum.amount ?? 0), count: e._count.id }]));
    const paidMap = new Map(paidAgg.map((p) => [p.userId, Number(p._sum.amount ?? 0)]));

    const data = users.map((u) => {
      const earned = earnedMap.get(u.id)?.earned ?? 0;
      const paidOut = paidMap.get(u.id) ?? 0;
      return {
        userId: u.id,
        name: u.name,
        email: u.email,
        employeeCode: u.employeeCode,
        role: u.role?.name,
        isActive: u.isActive,
        totalEarned: earned,
        totalPaidOut: paidOut,
        availableBalance: Math.round((earned - paidOut) * 100) / 100,
        totalTransactions: earnedMap.get(u.id)?.count ?? 0,
      };
    });

    return buildPaginatedResponse(data, total, page, limit);
  }

  async createPayout(targetUserId: string, paidById: string, dto: CreateIncentivePayoutDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const balance = await this.getAvailableBalance(targetUserId);
    if (dto.amount > balance) {
      throw new BadRequestException(`Payout amount exceeds available balance of ₹${balance.toFixed(2)}`);
    }

    const paidBy = await this.prisma.user.findUnique({ where: { id: paidById }, select: { name: true } });

    const payout = await this.prisma.incentivePayout.create({
      data: {
        userId: targetUserId,
        amount: dto.amount,
        paymentMode: dto.paymentMode,
        referenceNumber: dto.referenceNumber,
        notes: dto.notes,
        paidById,
      },
    });

    const remainingBalance = Math.round((balance - dto.amount) * 100) / 100;
    const isFullySettled = remainingBalance <= 0;

    if (user.email) {
      this.mail.notifyIncentivePayout({
        userName: user.name,
        userEmail: user.email,
        amount: dto.amount,
        paymentMode: dto.paymentMode,
        referenceNumber: dto.referenceNumber,
        notes: dto.notes,
        paidBy: paidBy?.name ?? 'Admin',
        remainingBalance,
        isFullySettled,
        paidAt: payout.createdAt,
      });
    }

    const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;
    this.notifications.notify(
      targetUserId,
      isFullySettled ? '✅ Incentive Wallet Fully Paid' : '💵 Incentive Payout Received',
      `${fmt(dto.amount)} paid to your incentive wallet by ${paidBy?.name ?? 'Admin'}. Remaining balance: ${fmt(remainingBalance)}`,
      'INCENTIVE_PAYOUT',
      { amount: dto.amount, remainingBalance },
    );

    return payout;
  }

  async getPayouts(userId: string, query: PaginationDto) {
    const { page = 1, limit = 20 } = query;
    const { skip, take } = paginate(page, limit);

    const [data, total] = await Promise.all([
      this.prisma.incentivePayout.findMany({
        where: { userId },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { paidBy: { select: { id: true, name: true } } },
      }),
      this.prisma.incentivePayout.count({ where: { userId } }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  async getTransactions(userId: string, query: PaginationDto & { year?: number; month?: number }) {
    const { page = 1, limit = 20, year, month } = query;
    const { skip, take } = paginate(page, limit);

    const where: any = { userId };
    if (year) where.year = Number(year);
    if (month) where.month = Number(month);

    const [data, total] = await Promise.all([
      this.prisma.incentiveTransaction.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          payment: {
            select: {
              id: true,
              paymentMode: true,
              bill: { select: { id: true, billNumber: true, chemist: { select: { shopName: true } } } },
            },
          },
        },
      }),
      this.prisma.incentiveTransaction.count({ where }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }
}
