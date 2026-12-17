import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../libs/database/src/prisma.service';
import { UserRole } from '../../../../libs/auth/src/user-role';
import { ChangeRoleDto } from '../auth/dto/auth.dto';
import { UsersService } from './users.service';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';

describe('UsersService', () => {
  const prisma = { user: { findUnique: vi.fn(), update: vi.fn() } };
  const service = new UsersService(prisma as unknown as PrismaService);
  beforeEach(() => vi.clearAllMocks());

  it('allows an admin to change another user role and returns safe fields', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'target' });
    const updated = { id: 'target', email: 'target@example.com', role: UserRole.ADMIN };
    prisma.user.update.mockResolvedValue(updated);
    await expect(service.changeRole('admin', 'target', UserRole.ADMIN)).resolves.toEqual(updated);
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { role: UserRole.ADMIN }, select: expect.not.objectContaining({ passwordHash: true }) }));
  });
  it('rejects self role changes', async () => {
    await expect(service.changeRole('same', 'same', UserRole.ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it('returns 404 for a missing target', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.changeRole('admin', 'missing', UserRole.USER)).rejects.toBeInstanceOf(NotFoundException);
  });
  it('rejects role values outside the enum', () => {
    const invalid = plainToInstance(ChangeRoleDto, { role: 'SUPERUSER' });
    expect(validateSync(invalid).some((error) => error.property === 'role')).toBe(true);
  });
});
