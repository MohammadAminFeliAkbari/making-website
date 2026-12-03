import { Module } from '@nestjs/common';
import { SettlementEventsConsumer } from './settlement-events.consumer';
import { SettlementService } from './settlement.service';

@Module({
  providers: [SettlementService, SettlementEventsConsumer],
  exports: [SettlementService],
})
export class SettlementModule {}
