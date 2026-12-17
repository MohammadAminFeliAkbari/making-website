import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';
import { PackagesService } from './packages.service';

describe('PackagesService', () => {
  const prisma = {
    creditPackage: {
      create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(),
    },
  };
  const service = new PackagesService(prisma as unknown as BillingPrismaService);

  beforeEach(() => vi.clearAllMocks());

  it('creates packages with normalized currency and decimal price', async () => {
    prisma.creditPackage.create.mockResolvedValue({ id: 'id' });
    await service.create({ name: ' Starter ', description: 'Credits', creditAmount: 10, price: 2.5, currency: 'usd', isActive: true });
    expect(prisma.creditPackage.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      name: 'Starter', currency: 'USD', price: new Prisma.Decimal(2.5), creditAmount: 10,
    }) });
  });

  it('lists inactive packages too', async () => {
    prisma.creditPackage.findMany.mockResolvedValue([]);
    await service.list();
    expect(prisma.creditPackage.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: 'desc' } });
  });

  it('deactivates instead of deleting a package', async () => {
    prisma.creditPackage.findUnique.mockResolvedValue({ id: 'id' });
    prisma.creditPackage.update.mockResolvedValue({ id: 'id', isActive: false });
    await service.deactivate('id');
    expect(prisma.creditPackage.update).toHaveBeenCalledWith({ where: { id: 'id' }, data: { isActive: false } });
  });

  it('returns not found for a missing package', async () => {
    prisma.creditPackage.findUnique.mockResolvedValue(null);
    await expect(service.find('missing')).rejects.toBeInstanceOf(NotFoundException);
  });
});
