import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { UserRole } from './user-role';

describe('RolesGuard', () => {
  const reflector = { getAllAndOverride: vi.fn() };
  const guard = new RolesGuard(reflector as unknown as Reflector);
  const context = (user?: object) => ({
    getHandler: () => ({}), getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

  it('allows endpoints without role metadata', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);
    expect(guard.canActivate(context())).toBe(true);
  });
  it('allows an ADMIN for an ADMIN-only endpoint', () => {
    reflector.getAllAndOverride.mockReturnValueOnce([UserRole.ADMIN]);
    expect(guard.canActivate(context({ role: UserRole.ADMIN }))).toBe(true);
  });
  it('forbids USER and old tokens without a role for ADMIN endpoints', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);
    expect(() => guard.canActivate(context({ role: UserRole.USER }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context({}))).toThrow(ForbiddenException);
  });
});
