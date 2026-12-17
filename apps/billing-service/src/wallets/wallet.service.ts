import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';
import { randomUUID } from 'node:crypto';

export const SIGNUP_BONUS_CREDITS = 10;

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(private readonly prisma: BillingPrismaService) {}

  async getWallet(userId: string): Promise<{ balance: number }> {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      select: { balance: true },
    });
    return { balance: wallet?.balance ?? 0 };
  }

  async getSummary(userId: string) {
    const [wallet, totals, packageTransactions] = await Promise.all([
      this.prisma.wallet.findUnique({ where: { userId }, select: { balance: true } }),
      this.prisma.creditTransaction.groupBy({ by: ['type'], where: { userId }, _sum: { amount: true } }),
      this.prisma.creditTransaction.findMany({ where: { userId, type: 'PACKAGE_PURCHASE' }, select: { amount: true, description: true } }),
    ]);
    const sum = (type: string) => totals.find((item) => item.type === type)?._sum.amount ?? 0;
    const freePackageCredits = packageTransactions.filter((item) => item.description.startsWith('Free credit package purchase:')).reduce((total, item) => total + item.amount, 0);
    const paidPackageCredits = packageTransactions.filter((item) => !item.description.startsWith('Free credit package purchase:')).reduce((total, item) => total + item.amount, 0);
    return {
      balance: wallet?.balance ?? 0,
      purchasedCredits: paidPackageCredits,
      consumedCredits: Math.abs(Math.min(0, sum('GENERATION_USAGE'))),
      freeCredits: sum('SIGNUP_BONUS') + freePackageCredits,
    };
  }

  async listTransactions(
    userId: string,
    requestedPage = 1,
    requestedPageSize = 20,
  ) {
    const page = Number.isFinite(requestedPage)
      ? Math.max(1, Math.floor(requestedPage))
      : 1;
    const pageSize = Number.isFinite(requestedPageSize)
      ? Math.min(100, Math.max(1, Math.floor(requestedPageSize)))
      : 20;
    const [total, transactions] = await this.prisma.$transaction([
      this.prisma.creditTransaction.count({ where: { userId } }),
      this.prisma.creditTransaction.findMany({
        where: { userId },
        select: {
          id: true,
          generationId: true,
          amount: true,
          type: true,
          description: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      transactions,
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async adjustWallet(userId: string, amount: number, reason: string) {
    if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 2_147_483_647) {
      throw new BadRequestException('Adjustment amount must be a non-zero 32-bit integer');
    }
    const description = reason.trim();
    if (!description) throw new BadRequestException('Adjustment reason is required');
    return this.prisma.$transaction(async (transaction) => {
      let wallet;
      if (amount < 0) {
        const changed = await transaction.wallet.updateMany({
          where: { userId, balance: { gte: Math.abs(amount) } },
          data: { balance: { decrement: Math.abs(amount) } },
        });
        if (changed.count !== 1) throw new BadRequestException('Wallet adjustment would make the balance negative');
        wallet = await transaction.wallet.findUnique({ where: { userId } });
      } else {
        wallet = await transaction.wallet.upsert({
          where: { userId },
          create: { userId, balance: amount },
          update: { balance: { increment: amount } },
        });
      }
      const creditTransaction = await transaction.creditTransaction.create({
        data: {
          userId,
          amount,
          type: 'ADMIN_ADJUSTMENT',
          description,
          idempotencyKey: `admin-adjustment:${randomUUID()}`,
        },
      });
      return { wallet, transaction: creditTransaction };
    });
  }

  async checkEligibility(
    userId: string,
  ): Promise<{ allowed: boolean; balance: number; reason?: string }> {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
      select: { balance: true },
    });
    const balance = wallet?.balance ?? 0;
    return balance > 0
      ? { allowed: true, balance }
      : { allowed: false, balance, reason: 'INSUFFICIENT_CREDITS' };
  }

  async initializeSignupWallet(userId: string): Promise<void> {
    const idempotencyKey = `signup-bonus:${userId}`;

    try {
      await this.prisma.$transaction(async (transaction) => {
        const existingWallet = await transaction.wallet.findUnique({
          where: { userId },
        });
        if (existingWallet) return;

        await transaction.wallet.create({
          data: { userId, balance: SIGNUP_BONUS_CREDITS },
        });
        await transaction.creditTransaction.create({
          data: {
            userId,
            amount: SIGNUP_BONUS_CREDITS,
            type: 'SIGNUP_BONUS',
            description: 'Signup bonus credits',
            idempotencyKey,
          },
        });
      });
    } catch (error) {
      // A concurrent duplicate can win the userId unique constraint between
      // findUnique and create. Its committed transaction already initialized
      // the wallet, so treating this as success preserves idempotency.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const wallet = await this.prisma.wallet.findUnique({
          where: { userId },
        });
        if (wallet) {
          this.logger.debug(`Signup wallet already initialized for ${userId}`);
          return;
        }
      }
      throw error;
    }
  }
}
