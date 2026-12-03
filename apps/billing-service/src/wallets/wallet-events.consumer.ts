import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventTypes } from '../../../../libs/common/src/contracts/event.contract';
import { EventBusService } from '../../../../libs/messaging/src/rabbitmq-event-bus.service';
import { WalletService } from './wallet.service';

type UserCreatedPayload = { userId?: unknown };

@Injectable()
export class WalletEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(WalletEventsConsumer.name);

  constructor(
    private readonly config: ConfigService,
    private readonly events: EventBusService,
    private readonly wallets: WalletService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (
      this.config.get<string>('RABBITMQ_CONSUMER_ENABLED', 'false') !== 'true'
    )
      return;

    await this.events.subscribe('billing-service.wallet.events', async (event) => {
      if (event.eventType !== EventTypes.userCreated) return;

      const { userId } = event.payload as UserCreatedPayload;
      if (typeof userId !== 'string' || userId.length === 0) {
        throw new Error(
          'users.user.created.v1 event is missing a valid userId',
        );
      }

      await this.wallets.initializeSignupWallet(userId);
      this.logger.log(`Processed ${event.eventType} (${event.eventId})`);
    });
  }
}
