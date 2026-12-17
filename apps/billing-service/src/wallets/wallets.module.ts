import { Module } from '@nestjs/common';
import { AuthModule } from '../../../../libs/auth/src/auth.module';
import { WalletEventsConsumer } from './wallet-events.consumer';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [AuthModule],
  providers: [WalletService, WalletEventsConsumer],
  exports: [WalletService],
  controllers: [WalletController],
})
export class WalletsModule {}
