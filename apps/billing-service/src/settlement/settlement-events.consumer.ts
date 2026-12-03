import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventTypes } from '../../../../libs/common/src/contracts/event.contract';
import { EventBusService } from '../../../../libs/messaging/src/rabbitmq-event-bus.service';
import { GenerationUsage, SettlementService } from './settlement.service';

@Injectable()
export class SettlementEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(SettlementEventsConsumer.name);

  constructor(
    private readonly config: ConfigService,
    private readonly events: EventBusService,
    private readonly settlement: SettlementService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (
      this.config.get<string>('RABBITMQ_CONSUMER_ENABLED', 'false') !== 'true'
    )
      return;
    await this.events.subscribe('billing-service.settlement.events', async (event) => {
      if (event.eventType !== EventTypes.generationUsage) return;
      await this.settlement.settle(event.payload as GenerationUsage);
      this.logger.log(`Processed ${event.eventType} (${event.eventId})`);
    });
  }
}
