import { Body, Controller, Delete, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../../../libs/auth/src/authenticated-user';
import { CurrentUser } from '../../../../libs/auth/src/current-user.decorator';
import { JwtAuthGuard } from '../../../../libs/auth/src/jwt-auth.guard';
import { Roles } from '../../../../libs/auth/src/roles.decorator';
import { RolesGuard } from '../../../../libs/auth/src/roles.guard';
import { UserRole } from '../../../../libs/auth/src/user-role';
import { PurchaseHistoryQueryDto } from '../payments/dto/checkout.dto';
import { PaymentsService } from '../payments/payments.service';
import { CreatePackageDto, UpdatePackageDto, UpdatePackageStatusDto } from './package.dto';
import { PackagesService } from './packages.service';

@ApiTags('Credit Packages')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('packages')
export class PackagesController {
  constructor(private readonly packages: PackagesService, private readonly payments: PaymentsService) {}

  @Post(':packageId/purchase')
  @UseGuards(JwtAuthGuard)
  @Roles(UserRole.USER, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Purchase an active credit package; send an Idempotency-Key header' })
  @ApiCreatedResponse({ description: 'Free purchase completed or paid checkout created' })
  purchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('packageId', new ParseUUIDPipe()) packageId: string,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.payments.purchasePackage(user.sub, packageId, idempotencyKey);
  }

  @Get('me/purchases')
  @UseGuards(JwtAuthGuard)
  @Roles(UserRole.USER, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the authenticated user’s package purchases' })
  @ApiOkResponse({ description: 'Paginated purchase history' })
  purchaseHistory(@CurrentUser() user: AuthenticatedUser, @Query() query: PurchaseHistoryQueryDto) {
    return this.payments.purchaseHistory(user.sub, query.page, query.pageSize, query.status);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @Roles(UserRole.USER, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active credit packages available to users' })
  @ApiOkResponse({ description: 'Active credit packages' })
  listActive() { return this.packages.listActive(); }

  @Post()
  @ApiOperation({ summary: 'Create a credit package (admin only)' })
  @ApiCreatedResponse({ description: 'Credit package created' })
  create(@Body() body: CreatePackageDto) { return this.packages.create(body); }

  @Get('admin')
  @ApiOperation({ summary: 'List all credit packages, including inactive (admin only)' })
  @ApiOkResponse({ description: 'All credit packages' })
  list() { return this.packages.list(); }

  @Get(':id')
  @ApiOperation({ summary: 'Get credit package details (admin only)' })
  @ApiOkResponse({ description: 'Credit package details' })
  @ApiNotFoundResponse({ description: 'Package not found' })
  find(@Param('id', new ParseUUIDPipe()) id: string) { return this.packages.find(id); }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a credit package (admin only)' })
  @ApiOkResponse({ description: 'Updated credit package' })
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdatePackageDto) { return this.packages.update(id, body); }

  @Delete(':id')
  @ApiOperation({ summary: 'Deactivate a credit package (admin only)' })
  @ApiOkResponse({ description: 'Package deactivated' })
  deactivate(@Param('id', new ParseUUIDPipe()) id: string) { return this.packages.deactivate(id); }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate or deactivate a credit package (admin only)' })
  @ApiOkResponse({ description: 'Package status updated' })
  updateStatus(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdatePackageStatusDto) {
    return this.packages.updateStatus(id, body.isActive);
  }
}
