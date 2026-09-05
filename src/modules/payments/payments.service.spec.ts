import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IncentivesService } from '../incentives/incentives.service';

const mockChemist = { shopName: 'MediShop', ownerName: 'Owner', email: 'chemist@example.com' };

const mockBill = {
  id: 'bill-1',
  billNumber: 'BILL-20260624-1234',
  originalBillId: 'ORG-001',
  totalAmount: 5000,
  paidAmount: 0,
  dueAmount: 5000,
  status: 'PENDING',
  chemist: mockChemist,
};

const mockPayment = {
  id: 'payment-1',
  billId: 'bill-1',
  amount: 2000,
  collectedById: 'user-1',
  collectedAt: new Date('2026-09-05'),
};

// `tx` mirrors the subset of the Prisma client used inside the transaction callback.
const makeTx = () => ({
  payment: { create: jest.fn().mockResolvedValue(mockPayment) },
  bill: { update: jest.fn().mockResolvedValue({}) },
});

const makePrisma = () => {
  const tx = makeTx();
  return {
    bill: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    payment: { findMany: jest.fn(), count: jest.fn(), aggregate: jest.fn(), groupBy: jest.fn() },
    // Mimics Prisma's interactive transaction: runs the callback against `tx`
    // so tests can assert what happened *inside* the atomic unit of work.
    $transaction: jest.fn((cb: (tx: ReturnType<typeof makeTx>) => Promise<any>) => cb(tx)),
    __tx: tx,
  };
};

const makeMail = () => ({
  notifyPaymentCollected: jest.fn(),
});

const makeNotifications = () => ({
  notifyAdmins: jest.fn(),
});

const makeIncentives = () => ({
  recordPaymentIncentive: jest.fn().mockResolvedValue(undefined),
});

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: ReturnType<typeof makePrisma>;
  let incentives: ReturnType<typeof makeIncentives>;
  let mail: ReturnType<typeof makeMail>;
  let notifications: ReturnType<typeof makeNotifications>;

  const dto = { billId: 'bill-1', amount: 2000, paymentMode: 'CASH' };

  beforeEach(async () => {
    prisma = makePrisma();
    incentives = makeIncentives();
    mail = makeMail();
    notifications = makeNotifications();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: mail },
        { provide: NotificationsService, useValue: notifications },
        { provide: IncentivesService, useValue: incentives },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    jest.clearAllMocks();
  });

  describe('collect', () => {
    it('throws NotFoundException when bill does not exist', async () => {
      prisma.bill.findUnique.mockResolvedValue(null);

      await expect(service.collect('user-1', dto as any)).rejects.toThrow(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when bill is already PAID', async () => {
      prisma.bill.findUnique.mockResolvedValue({ ...mockBill, status: 'PAID' });

      await expect(service.collect('user-1', dto as any)).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when amount exceeds due amount', async () => {
      prisma.bill.findUnique.mockResolvedValue(mockBill);

      await expect(
        service.collect('user-1', { ...dto, amount: 9999 } as any),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('captures the payment, updates the bill, and credits the wallet inside one transaction', async () => {
      prisma.bill.findUnique.mockResolvedValue(mockBill);
      prisma.user.findUnique.mockResolvedValue({ name: 'Collector', employeeCode: 'EMP01' });

      const result = await service.collect('user-1', dto as any);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.__tx.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ billId: 'bill-1', amount: 2000 }) }),
      );
      expect(prisma.__tx.bill.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'bill-1' },
          data: expect.objectContaining({ paidAmount: 2000, dueAmount: 3000, status: 'PARTIAL' }),
        }),
      );
      // The wallet credit must run through the *same* tx handed to $transaction,
      // not through a bare `prisma` call after it commits.
      expect(incentives.recordPaymentIncentive).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockPayment.id, amount: 2000 }),
        { id: 'user-1' },
        prisma.__tx,
      );
      expect(result).toEqual(mockPayment);
    });

    it('marks the bill PAID when the payment clears the full due amount', async () => {
      prisma.bill.findUnique.mockResolvedValue(mockBill);
      prisma.user.findUnique.mockResolvedValue({ name: 'Collector', employeeCode: 'EMP01' });

      await service.collect('user-1', { ...dto, amount: 5000 } as any);

      expect(prisma.__tx.bill.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ dueAmount: 0, status: 'PAID' }) }),
      );
    });

    it('rolls back the whole transaction — no payment, no wallet credit — if the wallet credit fails', async () => {
      prisma.bill.findUnique.mockResolvedValue(mockBill);
      prisma.user.findUnique.mockResolvedValue({ name: 'Collector', employeeCode: 'EMP01' });
      incentives.recordPaymentIncentive.mockRejectedValue(new Error('wallet insert failed'));

      await expect(service.collect('user-1', dto as any)).rejects.toThrow('wallet insert failed');
      // In a real Prisma transaction this failure rolls back payment.create and
      // bill.update too; here we assert the service propagates the failure
      // instead of swallowing it, which is what makes that rollback possible.
    });

    it('fires payment-collected notifications without awaiting them', async () => {
      prisma.bill.findUnique.mockResolvedValue(mockBill);
      prisma.user.findUnique.mockResolvedValue({ name: 'Collector', employeeCode: 'EMP01' });
      let resolveMail: () => void;
      mail.notifyPaymentCollected.mockReturnValue(new Promise<void>((res) => (resolveMail = res)));

      const result = await service.collect('user-1', dto as any);

      // collect() already resolved even though the mail promise above is still pending.
      expect(result).toEqual(mockPayment);
      expect(mail.notifyPaymentCollected).toHaveBeenCalled();
      expect(notifications.notifyAdmins).toHaveBeenCalled();
      resolveMail!();
    });
  });
});
