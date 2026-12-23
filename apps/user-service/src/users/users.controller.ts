import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../../../libs/auth/src/authenticated-user';
import { CurrentUser } from '../../../../libs/auth/src/current-user.decorator';
import { JwtAuthGuard } from '../../../../libs/auth/src/jwt-auth.guard';
import { Roles } from '../../../../libs/auth/src/roles.decorator';
import { RolesGuard } from '../../../../libs/auth/src/roles.guard';
import { UserRole } from '../../../../libs/auth/src/user-role';
import { ChangeRoleDto } from '../auth/dto/auth.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List safe user profiles for administrators' })
  @ApiOkResponse({ description: 'Safe user profiles: id, email, role, and createdAt.' })
  listUsers() { return this.users.listUsers(); }

  @Get('admin/lookup')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Find a user by exact email for administrative lookup' })
  @ApiOkResponse({ description: 'Safe user identity for an ADMIN payment search' })
  lookup(@Query('email') email: string) { return this.users.findByEmail(email); }

  @Patch(':userId/role')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Change a user role (ADMIN only)' })
  @ApiOkResponse({ description: 'Updated safe user profile: id, email, role, createdAt, updatedAt.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid bearer token.' })
  @ApiForbiddenResponse({ description: 'ADMIN role required, or an administrator attempted to change their own role.' })
  @ApiBadRequestResponse({ description: 'Invalid role value or user ID.' })
  @ApiNotFoundResponse({ description: 'Target user does not exist.' })
  changeRole(@CurrentUser() actor: AuthenticatedUser, @Param('userId', ParseUUIDPipe) userId: string, @Body() input: ChangeRoleDto) {
    return this.users.changeRole(actor.sub, userId, input.role);
  }
}
