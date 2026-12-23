import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../../libs/database/src/prisma.service';
import { UserRole } from '../../../../libs/auth/src/user-role';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  listUsers() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, role: true, createdAt: true },
    });
  }

  async findByEmail(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true, email: true } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async changeRole(actorId: string, userId: string, role: UserRole) {
    if (actorId === userId) throw new ForbiddenException('Administrators cannot change their own role');
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) throw new NotFoundException('User not found');
    return this.prisma.user.update({
      where: { id: userId },
      data: { role },
      select: { id: true, email: true, role: true, createdAt: true, updatedAt: true },
    });
  }
}
