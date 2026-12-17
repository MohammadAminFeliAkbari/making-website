import { Module } from '@nestjs/common';
import { AuthModule } from '../../../../libs/auth/src/auth.module';
import { PackagesController } from './packages.controller';
import { PackagesService } from './packages.service';
import { PaymentsModule } from '../payments/payments.module';

@Module({ imports: [AuthModule, PaymentsModule], controllers: [PackagesController], providers: [PackagesService] })
export class PackagesModule {}
