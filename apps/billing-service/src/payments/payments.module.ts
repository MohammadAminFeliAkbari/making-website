import { Module } from '@nestjs/common';
import { AuthModule } from '../../../../libs/auth/src/auth.module';
import { PaymentsController } from './payments.controller';
import { PAYMENT_PROVIDERS, PaymentsService } from './payments.service';
import { ZarinpalProvider } from './providers/zarinpal.provider';

@Module({
  imports: [AuthModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    ZarinpalProvider,
    { provide: PAYMENT_PROVIDERS, useFactory: (zarinpal: ZarinpalProvider) => [zarinpal], inject: [ZarinpalProvider] },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
