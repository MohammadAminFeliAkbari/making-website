import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../../../libs/auth/src/authenticated-user';
import { CurrentUser } from '../../../../libs/auth/src/current-user.decorator';
import { JwtAuthGuard } from '../../../../libs/auth/src/jwt-auth.guard';
import { AdminPaymentsQueryDto, CheckoutDto, PaymentCallbackQueryDto } from './dto/checkout.dto';
import { PaymentsService } from './payments.service';
import { Roles } from '../../../../libs/auth/src/roles.decorator';
import { RolesGuard } from '../../../../libs/auth/src/roles.guard';
import { UserRole } from '../../../../libs/auth/src/user-role';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly config: ConfigService) {}

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List payment records (ADMIN only)' })
  @ApiOkResponse({ description: 'Read-only payment records for administration' })
  adminList(@Query() query: AdminPaymentsQueryDto) {
    return this.payments.adminList(query);
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a payment for an active credit package' })
  @ApiCreatedResponse({ description: 'Payment created; redirectUrl is returned for paid packages' })
  checkout(@CurrentUser() user: AuthenticatedUser, @Body() body: CheckoutDto) {
    return this.payments.checkout(user.sub, body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the authenticated user’s payments' })
  @ApiOkResponse({ description: 'Payments owned by the authenticated user' })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.payments.listMine(user.sub);
  }

  @Get('me/:paymentId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get one payment owned by the authenticated user' })
  @ApiOkResponse({ description: 'Payment details' })
  getMine(@CurrentUser() user: AuthenticatedUser, @Param('paymentId', new ParseUUIDPipe()) paymentId: string) {
    return this.payments.getMine(user.sub, paymentId);
  }

  @Get('callback/:provider')
  @ApiOperation({ summary: 'Provider callback verified by the billing service' })
  @ApiOkResponse({ description: 'Verified payment result' })
  async callback(@Param('provider') provider: string, @Query() query: PaymentCallbackQueryDto, @Res() response: Response) {
    const result = await this.payments.handleCallback(provider, query);
    const paymentId = await this.payments.callbackPaymentId(provider, query.Authority);
    const returnUrl = this.config.get<string>('BILLING_RETURN_URL', 'http://localhost:3000/dashboard').replace(/\/$/, '');
    const target = new URL(returnUrl);
    if (paymentId) target.searchParams.set('paymentId', paymentId);
    target.searchParams.set('paymentStatus', result.status);
    return response.redirect(302, target.toString());
  }
}
