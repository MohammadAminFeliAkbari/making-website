import { Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';
import { SIGNUP_BONUS_CREDITS, WalletService } from './wallet.service';

describe('WalletService', () => {
  const userId = 'ad7eb327-2c4d-49dc-9b15-75817c26639f';
  let service: WalletService;
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    wallet: { findUnique: ReturnType<typeof vi.fn> };
  };
  let transaction: {
    wallet: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    creditTransaction: { create: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    transaction = {
      wallet: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      creditTransaction: { create: vi.fn() },
    };
    prisma = {
      $transaction: vi.fn(
        (callback: (tx: typeof transaction) => Promise<void>) =>
          callback(transaction),
      ),
      wallet: { findUnique: vi.fn() },
    };
    service = new WalletService(prisma as unknown as BillingPrismaService);
  });

  it('creates a wallet and signup transaction for a first-time user', async () => {
    await service.initializeSignupWallet(userId);

    expect(transaction.wallet.create).toHaveBeenCalledWith({
      data: { userId, balance: SIGNUP_BONUS_CREDITS },
    });
    expect(transaction.creditTransaction.create).toHaveBeenCalledWith({
      data: {
        userId,
        amount: SIGNUP_BONUS_CREDITS,
        type: 'SIGNUP_BONUS',
        description: 'Signup bonus credits',
        idempotencyKey: `signup-bonus:${userId}`,
      },
    });
  });

  it('initializes the wallet with exactly 500 credits', async () => {
    await service.initializeSignupWallet(userId);

    expect(transaction.wallet.create.mock.calls[0][0].data.balance).toBe(SIGNUP_BONUS_CREDITS);
    expect(
      transaction.creditTransaction.create.mock.calls[0][0].data.amount,
    ).toBe(SIGNUP_BONUS_CREDITS);
  });

  it('does not grant credits again for duplicate signup events', async () => {
    let wallet: object | null = null;
    transaction.wallet.findUnique.mockImplementation(async () => wallet);
    transaction.wallet.create.mockImplementation(async ({ data }) => {
      wallet = { id: 'wallet-id', ...data };
      return wallet;
    });

    await service.initializeSignupWallet(userId);
    await service.initializeSignupWallet(userId);

    expect(transaction.wallet.create).toHaveBeenCalledTimes(1);
    expect(transaction.creditTransaction.create).toHaveBeenCalledTimes(1);
  });

  it('performs both writes inside one transaction', async () => {
    const rootWalletCreate = vi.fn();
    const rootTransactionCreate = vi.fn();
    const atomicPrisma = {
      ...prisma,
      wallet: { findUnique: vi.fn(), create: rootWalletCreate },
      creditTransaction: { create: rootTransactionCreate },
    };
    service = new WalletService(
      atomicPrisma as unknown as BillingPrismaService,
    );

    await service.initializeSignupWallet(userId);

    expect(atomicPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(rootWalletCreate).not.toHaveBeenCalled();
    expect(rootTransactionCreate).not.toHaveBeenCalled();
    expect(transaction.wallet.create).toHaveBeenCalledTimes(1);
    expect(transaction.creditTransaction.create).toHaveBeenCalledTimes(1);
  });

  it('treats a concurrent unique wallet conflict as an idempotent success', async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: 'test',
      },
    );
    prisma.$transaction.mockRejectedValueOnce(conflict);
    prisma.wallet.findUnique.mockResolvedValueOnce({
      id: 'wallet-id',
      userId,
      balance: 500,
    });

    await expect(
      service.initializeSignupWallet(userId),
    ).resolves.toBeUndefined();
    expect(prisma.wallet.findUnique).toHaveBeenCalledWith({
      where: { userId },
    });
  });
});
