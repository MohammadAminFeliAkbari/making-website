import { BillingPrismaService } from '../prisma.service';
import { WalletService } from './wallet.service';

describe('Wallet APIs', () => {
  const userId = 'ad7eb327-2c4d-49dc-9b15-75817c26639f';
  it('returns only the authenticated user wallet balance', async () => {
    const prisma = {
      wallet: { findUnique: vi.fn().mockResolvedValue({ balance: 425 }) },
    };
    const service = new WalletService(
      prisma as unknown as BillingPrismaService,
    );

    await expect(service.getWallet(userId)).resolves.toEqual({ balance: 425 });
    expect(prisma.wallet.findUnique).toHaveBeenCalledWith({
      where: { userId },
      select: { balance: true },
    });
  });

  it('returns paginated transactions in descending order', async () => {
    const transactions = [{ id: 'tx-1', amount: 500 }];
    const prisma = {
      creditTransaction: {
        count: vi.fn().mockResolvedValue(21),
        findMany: vi.fn().mockResolvedValue(transactions),
      },
      $transaction: vi.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = new WalletService(
      prisma as unknown as BillingPrismaService,
    );

    await expect(
      service.listTransactions(userId, 2, 10),
    ).resolves.toMatchObject({
      page: 2,
      pageSize: 10,
      total: 21,
      totalPages: 3,
      transactions,
    });
    expect(prisma.creditTransaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId },
        skip: 10,
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  it('creates or adjusts a wallet and records the reason in one transaction', async () => {
    const transaction = {
      wallet: { upsert: vi.fn().mockResolvedValue({ userId, balance: 600 }) },
      creditTransaction: { create: vi.fn().mockResolvedValue({ id: 'tx-1' }) },
    };
    const prisma = {
      $transaction: vi.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const service = new WalletService(
      prisma as unknown as BillingPrismaService,
    );

    await service.adjustWallet(userId, 100, 'Support correction');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.wallet.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId },
        create: { userId, balance: 100 },
        update: { balance: { increment: 100 } },
      }),
    );
    expect(transaction.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId,
          amount: 100,
          type: 'ADMIN_ADJUSTMENT',
          description: 'Support correction',
        }),
      }),
    );
  });

  it('requires an adjustment reason', async () => {
    const service = new WalletService({} as BillingPrismaService);
    await expect(service.adjustWallet(userId, 100, '   ')).rejects.toThrow(
      'Adjustment reason is required',
    );
  });

  it('rejects a negative admin adjustment that exceeds the wallet balance', async () => {
    const transaction = {
      wallet: { updateMany: vi.fn().mockResolvedValue({ count: 0 }), findUnique: vi.fn() },
      creditTransaction: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction)) };
    const service = new WalletService(prisma as unknown as BillingPrismaService);
    await expect(service.adjustWallet(userId, -10, 'Correction')).rejects.toThrow('balance negative');
    expect(transaction.creditTransaction.create).not.toHaveBeenCalled();
  });
});
