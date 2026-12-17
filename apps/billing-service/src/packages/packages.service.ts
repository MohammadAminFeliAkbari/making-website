import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma';
import { BillingPrismaService } from '../prisma.service';
import { CreatePackageDto, UpdatePackageDto } from './package.dto';

@Injectable()
export class PackagesService {
  constructor(private readonly prisma: BillingPrismaService) {}

  create(dto: CreatePackageDto) {
    return this.prisma.creditPackage.create({ data: {
      name: dto.name.trim(),
      description: dto.description,
      creditAmount: dto.creditAmount,
      price: new Prisma.Decimal(dto.price),
      currency: dto.currency.toUpperCase(),
      isActive: dto.isActive,
    } });
  }

  list() {
    return this.prisma.creditPackage.findMany({ orderBy: { createdAt: 'desc' } });
  }

  listActive() {
    return this.prisma.creditPackage.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } });
  }

  async find(id: string) {
    const pkg = await this.prisma.creditPackage.findUnique({ where: { id } });
    if (!pkg) throw new NotFoundException('Credit package not found');
    return pkg;
  }

  async update(id: string, dto: UpdatePackageDto) {
    await this.find(id);
    return this.prisma.creditPackage.update({ where: { id }, data: this.toData(dto) });
  }

  async deactivate(id: string) {
    await this.find(id);
    return this.prisma.creditPackage.update({ where: { id }, data: { isActive: false } });
  }

  async updateStatus(id: string, isActive: boolean) {
    await this.find(id);
    return this.prisma.creditPackage.update({ where: { id }, data: { isActive } });
  }

  private toData(dto: CreatePackageDto | UpdatePackageDto): Prisma.CreditPackageUpdateInput {
    const data: Prisma.CreditPackageUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.creditAmount !== undefined) data.creditAmount = dto.creditAmount;
    if (dto.price !== undefined) data.price = new Prisma.Decimal(dto.price);
    if (dto.currency !== undefined) data.currency = dto.currency.toUpperCase();
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    return data;
  }
}
