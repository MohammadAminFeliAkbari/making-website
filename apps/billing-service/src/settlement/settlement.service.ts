import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';

export type GenerationUsage = {
  generationId: string;
  userId: string;
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  totalTokens: number | null;
  tokensUsed: number | null;
  status: 'COMPLETED' | 'FAILED';
};

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  constructor(private readonly prisma: BillingPrismaService) {}

  async settle(usage: GenerationUsage): Promise<void> {
    const tokensUsed = this.getTokensUsed(usage);
    if (tokensUsed === null) {
      this.logger.warn(
        `Skipping settlement for ${usage.generationId}: GapCode token usage was unavailable`,
      );
      return;
    }

    try {
      await this.prisma.$transaction(async (transaction) => {
        const existing = await transaction.aIUsage.findUnique({
          where: { generationId: usage.generationId },
        });
        if (existing) return;

        const chargedCredits = Math.floor(tokensUsed / 1000);

        await transaction.aIUsage.create({
          data: {
            generationId: usage.generationId,
            userId: usage.userId,
            provider: usage.provider,
            model: usage.model,
            inputTokens: 0,
            outputTokens: 0,
            cachedInputTokens: 0,
            totalTokens: tokensUsed,
            costUsd: new Prisma.Decimal(0),
            chargedCredits,
            pricingVersion: 'tokens-per-credit-1000',
            status: usage.status,
          },
        });
        const debited = await transaction.wallet.updateMany({
          where: { userId: usage.userId },
          data: { balance: { decrement: chargedCredits } },
        });
        if (debited.count !== 1) {
          throw new Error(`Wallet not found for usage settlement: ${usage.userId}`);
        }
        await transaction.creditTransaction.create({
          data: {
            userId: usage.userId,
            generationId: usage.generationId,
            amount: -chargedCredits,
            type: 'GENERATION_USAGE',
            description: `Generation usage: ${tokensUsed} tokens`,
            idempotencyKey: usage.generationId,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.aIUsage.findUnique({
          where: { generationId: usage.generationId },
        });
        if (existing) return;
      }
      throw error;
    }
  }

  private getTokensUsed(usage: GenerationUsage): number | null {
    const tokensUsed = usage.tokensUsed ?? usage.totalTokens;
    return typeof tokensUsed === 'number' && Number.isInteger(tokensUsed) && tokensUsed >= 0
      ? tokensUsed
      : null;
  }
}
