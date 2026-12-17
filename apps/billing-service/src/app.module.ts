import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MessagingModule } from '../../../libs/messaging/src/messaging.module';
import { BillingDatabaseModule } from './database.module';
import { HealthModule } from './health/health.module';
import { WalletsModule } from './wallets/wallets.module';
import { BillingController } from './billing.controller';
import { SettlementModule } from './settlement/settlement.module';
import { AuthModule } from '../../../libs/auth/src/auth.module';
import { PackagesModule } from './packages/packages.module';
import { PaymentsModule } from './payments/payments.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BillingDatabaseModule,
    MessagingModule,
    HealthModule,
    WalletsModule,
    SettlementModule,
    AuthModule,
    PackagesModule,
    PaymentsModule,
  ],
  controllers: [BillingController],
})
export class AppModule {}
