import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment as PaymentRecord, PaymentStatus, Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';
import { CheckoutDto, PaymentCallbackQueryDto } from './dto/checkout.dto';
import { PaymentProvider } from './payment-provider.interface';

export const PAYMENT_PROVIDERS = 'PAYMENT_PROVIDERS';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  constructor(
    private readonly prisma: BillingPrismaService,
    private readonly config: ConfigService,
    @Inject(PAYMENT_PROVIDERS) private readonly providers: PaymentProvider[],
  ) {}

  adminList(filters: { search?: string; status?: PaymentStatus; provider?: string; from?: string; to?: string }) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (filters.from) { const date = new Date(filters.from); if (!Number.isNaN(date.getTime())) createdAt.gte = date; }
    if (filters.to) { const date = new Date(filters.to); if (!Number.isNaN(date.getTime())) { date.setDate(date.getDate() + 1); createdAt.lt = date; } }
    return this.prisma.payment.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.provider ? { provider: { equals: filters.provider, mode: 'insensitive' } } : {}),
        ...(Object.keys(createdAt).length ? { createdAt } : {}),
        ...(filters.search ? { OR: [{ id: { contains: filters.search, mode: 'insensitive' } }, { userId: { contains: filters.search, mode: 'insensitive' } }] } : {}),
      },
      select: {
        id: true, userId: true, packageId: true, packageName: true, amount: true,
        currency: true, creditAmount: true, status: true, provider: true,
        providerReference: true, trackingCode: true, paidAt: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' }, take: 500,
    });
  }

  async checkout(userId: string, dto: CheckoutDto) {
    const existing = await this.prisma.payment.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
    });
    if (existing) {
      if (existing.packageId !== dto.packageId) throw new ConflictException('Idempotency key was already used for another package');
      return this.checkoutResult(existing);
    }

    const creditPackage = await this.prisma.creditPackage.findFirst({ where: { id: dto.packageId, isActive: true } });
    if (!creditPackage) throw new NotFoundException('Active credit package not found');
    const provider = this.provider('zarinpal');
    const free = creditPackage.price.isZero();
    if (!free && (!this.config.get<string>('ZARINPAL_MERCHANT_ID', '').trim() || !this.publicUrl())) {
      throw new ServiceUnavailableException('Payment provider is not configured');
    }

    if (free) {
      let payment: PaymentRecord;
      try {
        payment = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.payment.findFirst({
          where: { userId, packageId: creditPackage.id, provider: 'free', status: 'PAID' },
        });
        if (claimed) throw new ConflictException('This free package has already been claimed');
        const created = await tx.payment.create({ data: {
          userId,
          packageId: creditPackage.id,
          packageName: creditPackage.name,
          amount: creditPackage.price,
          currency: creditPackage.currency.toUpperCase(),
          creditAmount: creditPackage.creditAmount,
          provider: 'free',
          status: 'PAID',
          paidAt: new Date(),
          idempotencyKey: dto.idempotencyKey,
        } });
        await tx.wallet.upsert({
          where: { userId },
          create: { userId, balance: created.creditAmount },
          update: { balance: { increment: created.creditAmount } },
        });
        await tx.creditTransaction.create({ data: {
          userId,
          amount: created.creditAmount,
          type: 'PACKAGE_PURCHASE',
          description: `Free credit package purchase: ${created.id}`,
          idempotencyKey: `payment:${created.id}`,
        } });
          return created;
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const sameRequest = await this.prisma.payment.findUnique({
            where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
          });
          if (sameRequest) {
            if (sameRequest.packageId !== dto.packageId) throw new ConflictException('Idempotency key was already used for another package');
            return this.checkoutResult(sameRequest);
          }
          const alreadyClaimed = await this.prisma.payment.findFirst({ where: { userId, packageId: dto.packageId, provider: 'free', status: 'PAID' } });
          if (alreadyClaimed) throw new ConflictException('This free package has already been claimed');
        }
        throw error;
      }
      this.logger.log(`Free package payment ${payment.id} settled for user ${userId}`);
      return this.checkoutResult(payment);
    }

    let payment: PaymentRecord;
    try {
      payment = await this.prisma.payment.create({ data: {
      userId,
      packageId: creditPackage.id,
      packageName: creditPackage.name,
      amount: creditPackage.price,
      currency: creditPackage.currency.toUpperCase(),
      creditAmount: creditPackage.creditAmount,
      provider: free ? 'free' : provider.id,
      idempotencyKey: dto.idempotencyKey,
      } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.checkoutResult(await this.getIdempotentPayment(userId, dto.idempotencyKey, dto.packageId));
      }
      throw error;
    }
    this.logger.log(`Payment ${payment.id} created for user ${userId} with provider ${provider.id}`);

    try {
      const request = await provider.createPaymentRequest({
        paymentId: payment.id,
        amount: this.providerAmount(payment.amount, payment.currency),
        currency: payment.currency,
        description: `Credit package ${creditPackage.name}`,
        callbackUrl: `${this.publicUrl()}/api/payments/callback/${provider.id}`,
      });
      const updated = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { authority: request.authority },
      });
      return { ...this.checkoutResult(updated), redirectUrl: request.redirectUrl };
    } catch (error) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      throw error;
    }
  }

  listMine(userId: string) {
    return this.prisma.payment.findMany({
      where: { userId },
      select: this.safePaymentSelect(),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async purchasePackage(userId: string, packageId: string, idempotencyKey: string) {
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency-Key header must contain 8 to 128 characters');
    }
    const result = await this.checkout(userId, { packageId, idempotencyKey });
    const payment = await this.prisma.payment.findUnique({ where: { id: result.id } });
    if (!payment) throw new NotFoundException('Payment not found');

    if (payment.provider === 'free' && payment.status === 'PAID') {
      const wallet = await this.prisma.wallet.findUnique({ where: { userId }, select: { balance: true } });
      return {
        success: true,
        type: 'FREE' as const,
        status: 'COMPLETED' as const,
        creditedAmount: payment.creditAmount,
        newWalletBalance: wallet?.balance ?? 0,
        purchase: {
          paymentId: payment.id,
          packageId: payment.packageId,
          packageName: payment.packageName,
          price: payment.amount,
          currency: payment.currency,
          purchasedAt: payment.paidAt,
        },
      };
    }

    return {
      success: payment.status === 'PENDING' || payment.status === 'PAID',
      type: 'PAID' as const,
      status: payment.status,
      paymentId: payment.id,
      ...(result.redirectUrl ? { redirectUrl: result.redirectUrl } : {}),
    };
  }

  async purchaseHistory(userId: string, page = 1, pageSize = 20, status?: PaymentStatus) {
    const where = { userId, ...(status ? { status } : {}) };
    const [total, purchases] = await this.prisma.$transaction([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        select: {
          id: true,
          packageId: true,
          packageName: true,
          creditAmount: true,
          amount: true,
          currency: true,
          status: true,
          provider: true,
          providerReference: true,
          trackingCode: true,
          createdAt: true,
          paidAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { purchases, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async getMine(userId: string, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, userId }, select: this.safePaymentSelect() });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async callbackPaymentId(provider: string, authority: string) {
    const record = await this.prisma.payment.findFirst({ where: { provider, authority }, select: { id: true } });
    return record?.id ?? null;
  }

  async handleCallback(providerId: string, query: PaymentCallbackQueryDto) {
    if (!this.providers.some((candidate) => candidate.id === providerId)) {
      throw new BadRequestException('Unknown payment provider callback');
    }
    const provider = this.provider(providerId);
    const payment = await this.prisma.payment.findFirst({ where: { provider: providerId, authority: query.Authority } });
    if (!payment) throw new BadRequestException('Unknown payment callback');
    if (payment.status === 'PAID') return { status: payment.status, trackingCode: payment.trackingCode };
    if (payment.status !== 'PENDING') return { status: payment.status };

    if (query.Status.toUpperCase() !== 'OK') {
      // Callback status is user/provider supplied and unauthenticated. Do not
      // let it mutate a financial record; only verification can settle it.
      return { status: 'PENDING' };
    }

    const claim = await this.prisma.payment.updateMany({
      where: { id: payment.id, status: 'PENDING', authority: query.Authority },
      data: { status: 'PROCESSING' },
    });
    if (claim.count === 0) {
      const current = await this.prisma.payment.findUnique({ where: { id: payment.id } });
      return { status: current?.status ?? 'PROCESSING', trackingCode: current?.trackingCode ?? null };
    }

    let verification;
    try {
      verification = await provider.verifyPayment(
        query.Authority,
        this.providerAmount(payment.amount, payment.currency),
        payment.currency,
      );
    } catch (error) {
      await this.prisma.payment.updateMany({ where: { id: payment.id, status: 'PROCESSING' }, data: { status: 'PENDING' } });
      this.logger.warn(`Provider verification could not complete for payment ${payment.id}; callback may be retried`);
      throw error;
    }
    if (!verification.verified || !verification.providerReference) {
      await this.prisma.payment.updateMany({ where: { id: payment.id, status: 'PROCESSING' }, data: { status: 'FAILED' } });
      this.logger.warn(`Provider verification failed for payment ${payment.id}`);
      return { status: 'FAILED' };
    }
    if (verification.amount !== undefined && new Prisma.Decimal(verification.amount).comparedTo(payment.amount) !== 0) {
      await this.prisma.payment.updateMany({ where: { id: payment.id, status: 'PROCESSING' }, data: { status: 'FAILED' } });
      throw new BadRequestException('Verified payment amount does not match the original payment');
    }

    let settled: boolean;
    try {
      settled = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PROCESSING', authority: query.Authority },
        data: {
          status: 'PAID',
          providerReference: verification.providerReference,
          trackingCode: verification.trackingCode,
          paidAt: new Date(),
        },
      });
      if (changed.count === 0) return false;
      await tx.wallet.upsert({
        where: { userId: payment.userId },
        create: { userId: payment.userId, balance: payment.creditAmount },
        update: { balance: { increment: payment.creditAmount } },
      });
      await tx.creditTransaction.create({ data: {
        userId: payment.userId,
        amount: payment.creditAmount,
        type: 'PACKAGE_PURCHASE',
        description: `Credit package purchase: ${payment.id}`,
        idempotencyKey: `payment:${payment.id}`,
      } });
      return true;
      });
    } catch (error) {
      const uniqueConflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'PROCESSING' },
        data: { status: uniqueConflict ? 'FAILED' : 'PENDING' },
      });
      if (uniqueConflict) throw new ConflictException('Provider reference was already used for another payment');
      throw error;
    }
    if (!settled) return { status: 'PAID', trackingCode: verification.trackingCode };
    this.logger.log(`Payment ${payment.id} verified and credits deposited for user ${payment.userId}`);
    return { status: 'PAID', trackingCode: verification.trackingCode };
  }

  private async getIdempotentPayment(userId: string, idempotencyKey: string, packageId: string) {
    const existing = await this.prisma.payment.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
    });
    if (!existing) throw new ConflictException('Payment with this idempotency key already exists');
    if (existing.packageId !== packageId) throw new ConflictException('Idempotency key was already used for another package');
    return existing;
  }

  private checkoutResult(payment: { id: string; status: string; amount: Prisma.Decimal; currency: string; creditAmount: number; authority: string | null }) {
    const provider = payment.authority ? this.provider('zarinpal') : null;
    return {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      creditAmount: payment.creditAmount,
      ...(payment.authority && provider ? { redirectUrl: provider.getRedirectUrl(payment.authority) } : {}),
    };
  }

  private safePaymentSelect() {
    return {
      id: true, userId: true, packageId: true, packageName: true, amount: true,
      currency: true, creditAmount: true, status: true, provider: true,
      providerReference: true, trackingCode: true, paidAt: true, createdAt: true,
    } as const;
  }

  private provider(id: string): PaymentProvider {
    const provider = this.providers.find((candidate) => candidate.id === id);
    if (!provider) throw new ServiceUnavailableException(`Payment provider '${id}' is unavailable`);
    return provider;
  }

  private publicUrl(): string {
    return this.config.get<string>('BILLING_PUBLIC_URL', '').trim().replace(/\/$/, '');
  }

  private providerAmount(amount: Prisma.Decimal, currency: string): string {
    if (currency !== 'IRR' || !amount.isInteger()) throw new BadRequestException('Selected payment provider accepts integer IRR package prices only');
    const value = amount.toFixed(0);
    if (!Number.isSafeInteger(Number(value))) throw new BadRequestException('Payment amount exceeds provider precision limits');
    return value;
  }
}
