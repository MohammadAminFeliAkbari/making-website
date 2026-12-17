import { BillingPrismaService } from '../prisma.service';
import { SettlementService } from './settlement.service';

describe('SettlementService', () => {
  const usage = {
    generationId: '1c1e0a1f-6a78-49d4-a7b3-0c7f1fbd3f4f',
    userId: 'ad7eb327-2c4d-49dc-9b15-75817c26639f',
    provider: 'test-provider',
    model: 'test-model',
    inputTokens: null,
    outputTokens: null,
    cachedInputTokens: null,
    totalTokens: 21279,
    tokensUsed: 21279,
    status: 'COMPLETED' as const,
  };
  let transaction: any;
  let prisma: any;
  let service: SettlementService;

  beforeEach(() => {
    transaction = {
      aIUsage: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      wallet: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      creditTransaction: { create: vi.fn() },
    };
    prisma = {
      $transaction: vi.fn((callback: (tx: any) => Promise<void>) =>
        callback(transaction),
      ),
      aIUsage: { findUnique: vi.fn() },
    };
    service = new SettlementService(prisma as BillingPrismaService);
  });

  it.each([
    [21279, 21],
    [1000, 1],
    [999, 0],
    [1500, 1],
  ])('deducts floor(tokensUsed / 1000) for %i tokens', async (tokensUsed, credits) => {
    const generationUsage = { ...usage, totalTokens: tokensUsed, tokensUsed };
    await service.settle(generationUsage);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.aIUsage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          generationId: usage.generationId,
          totalTokens: tokensUsed,
          costUsd: expect.anything(),
          chargedCredits: credits,
          pricingVersion: 'tokens-per-credit-1000',
        }),
      }),
    );
    expect(transaction.wallet.updateMany).toHaveBeenCalledWith({
      where: { userId: usage.userId, balance: { gte: credits } },
      data: { balance: { decrement: credits } },
    });
    expect(transaction.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: -credits,
          generationId: usage.generationId,
          description: `Generation usage: ${tokensUsed} tokens`,
          idempotencyKey: usage.generationId,
        }),
      }),
    );
  });

  it('does not settle duplicate generation events', async () => {
    await service.settle(usage);
    transaction.aIUsage.findUnique.mockResolvedValue({ id: 'existing-usage' });
    await service.settle(usage);

    expect(transaction.aIUsage.create).toHaveBeenCalledTimes(1);
    expect(transaction.wallet.updateMany).toHaveBeenCalledTimes(1);
    expect(transaction.creditTransaction.create).toHaveBeenCalledTimes(1);
  });

  it('does not charge when token usage is unavailable', async () => {
    await service.settle({
      ...usage,
      totalTokens: null,
      tokensUsed: null,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('charges failed generations when GapCode reports usage', async () => {
    await service.settle({ ...usage, status: 'FAILED' });
    expect(transaction.wallet.updateMany).toHaveBeenCalledWith({
      where: { userId: usage.userId, balance: { gte: 21 } },
      data: { balance: { decrement: 21 } },
    });
  });

  it('does not debit when the available balance is insufficient', async () => {
    transaction.wallet.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.settle({ ...usage, tokensUsed: 10000, totalTokens: 10000 })).rejects.toThrow('Insufficient wallet balance');
    expect(transaction.creditTransaction.create).not.toHaveBeenCalled();
  });
});
