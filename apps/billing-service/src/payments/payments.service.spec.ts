import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BillingPrismaService } from '../prisma.service';
import { PaymentsService } from './payments.service';
import { Prisma } from '../generated/prisma';
import { PaymentProvider } from './payment-provider.interface';

describe('PaymentsService callback settlement', () => {
  const payment = {
    id: 'payment-1', userId: 'user-1', packageId: 'package-1',
    amount: new Prisma.Decimal(1000),
    currency: 'IRR', creditAmount: 50, status: 'PENDING', provider: 'zarinpal', authority: 'auth-1',
    trackingCode: null,
  };
  const provider: PaymentProvider = {
    id: 'zarinpal',
    createPaymentRequest: vi.fn(),
    getRedirectUrl: vi.fn(() => 'https://gateway.test/auth-1'),
    verifyPayment: vi.fn(),
  };
  let prisma: Record<string, any>;
  let service: PaymentsService;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma = {
      payment: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      creditPackage: { findFirst: vi.fn() },
      wallet: { findUnique: vi.fn().mockResolvedValue({ balance: 25 }) },
      $transaction: vi.fn(),
    };
    service = new PaymentsService(
      prisma as unknown as BillingPrismaService,
      { get: vi.fn((key: string) => key === 'BILLING_PUBLIC_URL' ? 'https://billing.test' : 'merchant') } as any,
      [provider],
    );
  });

  it('verifies a successful payment and deposits credits atomically', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    vi.mocked(provider.verifyPayment).mockResolvedValue({ verified: true, providerReference: 'ref-7', trackingCode: 'track-7', amount: '1000' });
    const tx = {
      payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      wallet: { upsert: vi.fn().mockResolvedValue({ balance: 50 }) },
      creditTransaction: { create: vi.fn().mockResolvedValue({ id: 'tx-1' }) },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }))
      .resolves.toEqual({ status: 'PAID', trackingCode: 'track-7' });
    expect(provider.verifyPayment).toHaveBeenCalledWith('auth-1', '1000', 'IRR');
    expect(tx.wallet.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1' }, create: { userId: 'user-1', balance: 50 },
    }));
    expect(tx.creditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ idempotencyKey: 'payment:payment-1', amount: 50, type: 'PACKAGE_PURCHASE' }),
    }));
  });

  it('marks an unverified payment failed without depositing credits', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    vi.mocked(provider.verifyPayment).mockResolvedValue({ verified: false, providerReference: null, trackingCode: null });
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }))
      .resolves.toEqual({ status: 'FAILED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'FAILED' } }));
  });

  it('rejects callbacks with an unknown authority', async () => {
    prisma.payment.findFirst.mockResolvedValue(null);
    await expect(service.handleCallback('zarinpal', { Authority: 'unknown', Status: 'OK' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(provider.verifyPayment).not.toHaveBeenCalled();
  });

  it('does not let an unverified non-success callback mutate a payment', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'NOK' })).resolves.toEqual({ status: 'PENDING' });
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(provider.verifyPayment).not.toHaveBeenCalled();
  });

  it('does not reverify or redeliver credits for a duplicate callback', async () => {
    prisma.payment.findFirst.mockResolvedValue({ ...payment, status: 'PAID', trackingCode: 'track-7' });
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }))
      .resolves.toEqual({ status: 'PAID', trackingCode: 'track-7' });
    expect(provider.verifyPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('fails and rejects a provider amount mismatch', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    vi.mocked(provider.verifyPayment).mockResolvedValue({ verified: true, providerReference: 'ref-7', trackingCode: 'track-7', amount: '999' });
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.payment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'FAILED' } }));
  });

  it('rejects a provider reference already attached to another payment', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    vi.mocked(provider.verifyPayment).mockResolvedValue({ verified: true, providerReference: 'ref-7', trackingCode: 'track-7', amount: '1000' });
    const duplicateReference = new Prisma.PrismaClientKnownRequestError('Duplicate provider reference', { code: 'P2002', clientVersion: 'test' });
    const tx = {
      payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      wallet: { upsert: vi.fn() },
      creditTransaction: { create: vi.fn().mockRejectedValue(duplicateReference) },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.wallet.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.payment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'payment-1', status: 'PROCESSING' }, data: { status: 'FAILED' } }));
  });

  it('does not deposit if another callback already claimed the payment', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValue({ count: 0 });
    prisma.payment.findUnique.mockResolvedValue({ status: 'PROCESSING', trackingCode: null });
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }))
      .resolves.toMatchObject({ status: 'PROCESSING' });
    expect(provider.verifyPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('settles concurrent callbacks at most once', async () => {
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValue({ ...payment, status: 'PROCESSING' });
    vi.mocked(provider.verifyPayment).mockResolvedValue({ verified: true, providerReference: 'ref-7', trackingCode: 'track-7', amount: '1000' });
    const tx = {
      payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      wallet: { upsert: vi.fn().mockResolvedValue({ balance: 50 }) },
      creditTransaction: { create: vi.fn().mockResolvedValue({ id: 'tx-1' }) },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    const results = await Promise.all([
      service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }),
      service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['PAID', 'PROCESSING']);
    expect(provider.verifyPayment).toHaveBeenCalledTimes(1);
    expect(tx.wallet.upsert).toHaveBeenCalledTimes(1);
    expect(tx.creditTransaction.create).toHaveBeenCalledTimes(1);
  });

  it('does not reveal a payment owned by another user', async () => {
    prisma.payment.findFirst.mockResolvedValue(null);
    await expect(service.getMine('user-2', 'payment-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.payment.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'payment-1', userId: 'user-2' }, select: expect.objectContaining({ id: true, status: true }) }));
  });

  it('rejects reusing a user idempotency key for a different package', async () => {
    prisma.payment.findUnique.mockResolvedValue({ ...payment, packageId: 'different' });
    await expect(service.checkout('user-1', { packageId: 'package-1', idempotencyKey: 'key-12345678' }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('settles a free purchase immediately in one atomic operation', async () => {
    const freePackage = { id: 'free-package', name: 'Welcome', price: new Prisma.Decimal(0), currency: 'IRR', creditAmount: 25, isActive: true };
    const created = { ...payment, id: 'free-payment', packageId: freePackage.id, packageName: freePackage.name, amount: freePackage.price, creditAmount: 25, provider: 'free', status: 'PAID', authority: null };
    prisma.payment.findUnique.mockResolvedValueOnce(null).mockResolvedValue(created);
    prisma.creditPackage.findFirst.mockResolvedValue(freePackage);
    const tx = {
      payment: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue(created) },
      wallet: { upsert: vi.fn().mockResolvedValue({ balance: 25 }) },
      creditTransaction: { create: vi.fn().mockResolvedValue({ id: 'credit-1' }) },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    await expect(service.purchasePackage('user-1', freePackage.id, 'free-key-123456')).resolves.toMatchObject({ type: 'FREE', status: 'COMPLETED', creditedAmount: 25 });
    expect(tx.wallet.upsert).toHaveBeenCalledTimes(1);
    expect(tx.creditTransaction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ amount: 25, idempotencyKey: 'payment:free-payment' }) }));
    expect(provider.createPaymentRequest).not.toHaveBeenCalled();
  });

  it('does not credit a previously claimed free package again with a new key', async () => {
    const freePackage = { id: 'free-package', name: 'Welcome', price: new Prisma.Decimal(0), currency: 'IRR', creditAmount: 25, isActive: true };
    prisma.payment.findUnique.mockResolvedValue(null);
    prisma.creditPackage.findFirst.mockResolvedValue(freePackage);
    const tx = {
      payment: { findFirst: vi.fn().mockResolvedValue({ ...payment, provider: 'free', status: 'PAID' }), create: vi.fn() },
      wallet: { upsert: vi.fn() }, creditTransaction: { create: vi.fn() },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    await expect(service.checkout('user-1', { packageId: freePackage.id, idempotencyKey: 'new-key-123456' })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.wallet.upsert).not.toHaveBeenCalled();
    expect(tx.creditTransaction.create).not.toHaveBeenCalled();
  });

  it('handles concurrent requests with the same free-purchase key exactly once', async () => {
    const freePackage = { id: 'free-package', name: 'Welcome', price: new Prisma.Decimal(0), currency: 'IRR', creditAmount: 25, isActive: true };
    const created = { ...payment, id: 'free-payment', packageId: freePackage.id, packageName: freePackage.name, amount: freePackage.price, creditAmount: 25, provider: 'free', status: 'PAID', authority: null };
    let stored: typeof created | null = null;
    let lookups = 0;
    let release!: () => void;
    const bothArrived = new Promise<void>((resolve) => { release = resolve; });
    prisma.payment.findUnique.mockImplementation(async () => stored);
    prisma.creditPackage.findFirst.mockResolvedValue(freePackage);
    const tx = {
      payment: {
        findFirst: vi.fn(async () => { lookups++; if (lookups === 2) release(); await bothArrived; return null; }),
        create: vi.fn(async () => {
          if (stored) throw new Prisma.PrismaClientKnownRequestError('Duplicate payment key', { code: 'P2002', clientVersion: 'test' });
          stored = created;
          return created;
        }),
      },
      wallet: { upsert: vi.fn().mockResolvedValue({ balance: 25 }) },
      creditTransaction: { create: vi.fn().mockResolvedValue({ id: 'credit-1' }) },
    };
    prisma.$transaction.mockImplementation((fn: (value: typeof tx) => unknown) => fn(tx));

    const results = await Promise.all([
      service.checkout('user-1', { packageId: freePackage.id, idempotencyKey: 'same-free-key-123' }),
      service.checkout('user-1', { packageId: freePackage.id, idempotencyKey: 'same-free-key-123' }),
    ]);
    expect(results).toHaveLength(2);
    expect(tx.wallet.upsert).toHaveBeenCalledTimes(1);
    expect(tx.creditTransaction.create).toHaveBeenCalledTimes(1);
  });

  it('creates a paid checkout without crediting before provider verification', async () => {
    const paidPackage = { id: 'paid-package', name: 'Pro', price: new Prisma.Decimal(1000), currency: 'IRR', creditAmount: 50, isActive: true };
    const created = { ...payment, id: 'paid-payment', packageId: paidPackage.id, amount: paidPackage.price, creditAmount: 50, authority: null };
    prisma.payment.findUnique.mockResolvedValue(null);
    prisma.creditPackage.findFirst.mockResolvedValue(paidPackage);
    prisma.payment.create.mockResolvedValue(created);
    prisma.payment.update.mockResolvedValue({ ...created, authority: 'auth-checkout' });
    vi.mocked(provider.createPaymentRequest).mockResolvedValue({ authority: 'auth-checkout', redirectUrl: 'https://gateway.test/auth-checkout' });

    await expect(service.checkout('user-1', { packageId: paidPackage.id, idempotencyKey: 'paid-key-123456' })).resolves.toMatchObject({ status: 'PENDING', redirectUrl: 'https://gateway.test/auth-checkout' });
    expect(provider.createPaymentRequest).toHaveBeenCalledWith(expect.objectContaining({ amount: '1000', currency: 'IRR' }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses to purchase an inactive package', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);
    prisma.creditPackage.findFirst.mockResolvedValue(null);
    await expect(service.checkout('user-1', { packageId: 'inactive-package', idempotencyKey: 'inactive-key-123' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.creditPackage.findFirst).toHaveBeenCalledWith({ where: { id: 'inactive-package', isActive: true } });
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it('does not re-credit a refunded payment if a callback is replayed', async () => {
    prisma.payment.findFirst.mockResolvedValue({ ...payment, status: 'REFUNDED' });
    await expect(service.handleCallback('zarinpal', { Authority: 'auth-1', Status: 'OK' })).resolves.toMatchObject({ status: 'REFUNDED' });
    expect(provider.verifyPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
