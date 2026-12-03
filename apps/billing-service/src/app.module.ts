import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MessagingModule } from '../../../libs/messaging/src/messaging.module';
import { BillingDatabaseModule } from './database.module';
import { HealthModule } from './health/health.module';
import { WalletsModule } from './wallets/wallets.module';
import { BillingController } from './billing.controller';
import { SettlementModule } from './settlement/settlement.module';
import { AuthModule } from '../../../libs/auth/src/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BillingDatabaseModule,
    MessagingModule,
    HealthModule,
    WalletsModule,
    SettlementModule,
    AuthModule,
  ],
  controllers: [BillingController],
})
export class AppModule {}
