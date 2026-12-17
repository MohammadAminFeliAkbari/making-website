import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../../../libs/auth/src/authenticated-user';
import { CurrentUser } from '../../../../libs/auth/src/current-user.decorator';
import { JwtAuthGuard } from '../../../../libs/auth/src/jwt-auth.guard';
import { Roles } from '../../../../libs/auth/src/roles.decorator';
import { RolesGuard } from '../../../../libs/auth/src/roles.guard';
import { UserRole } from '../../../../libs/auth/src/user-role';
import { AdjustWalletDto } from './wallet.dto';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(private readonly wallets: WalletService) {}

  @Get('me')
  getMyWallet(@CurrentUser() user: AuthenticatedUser) {
    return this.wallets.getWallet(user.sub);
  }

  @Get('me/summary')
  getMySummary(@CurrentUser() user: AuthenticatedUser) {
    return this.wallets.getSummary(user.sub);
  }

  @Get('me/transactions')
  getMyTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    return this.wallets.listTransactions(
      user.sub,
      Number(page),
      Number(pageSize),
    );
  }

  @Post('admin/adjust')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  adjust(
    @CurrentUser() _admin: AuthenticatedUser,
    @Body() body: AdjustWalletDto,
  ) {
    return this.wallets.adjustWallet(body.userId, body.amount, body.reason);
  }
}
