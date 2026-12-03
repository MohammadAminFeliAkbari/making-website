import { Body, Controller, Post } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { WalletService } from './wallets/wallet.service';

class CheckEligibilityDto {
  @IsString()
  @MinLength(1)
  userId!: string;
}

@Controller('internal/billing')
export class BillingController {
  constructor(private readonly wallets: WalletService) {}

  @Post('check-eligibility')
  checkEligibility(@Body() input: CheckEligibilityDto) {
    return this.wallets.checkEligibility(input.userId);
  }
}
