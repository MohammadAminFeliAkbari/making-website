import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type EligibilityResponse = {
  allowed?: unknown;
  balance?: unknown;
  reason?: unknown;
};

@Injectable()
export class BillingEligibilityService {
  constructor(private readonly config: ConfigService) {}

  async assertEligible(userId: string): Promise<void> {
    const baseUrl = this.config
      .get<string>('BILLING_SERVICE_URL', 'http://localhost:3004')
      .replace(/\/$/, '');
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.get<number>('BILLING_REQUEST_TIMEOUT_MS', 5000),
    );

    let response: Response;
    try {
      response = await fetch(
        `${baseUrl}/api/internal/billing/check-eligibility`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ userId }),
          signal: controller.signal,
        },
      );
    } catch {
      throw new ServiceUnavailableException('Billing service is unavailable');
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok)
      throw new ServiceUnavailableException(
        'Billing service rejected the eligibility request',
      );

    let result: EligibilityResponse;
    try {
      result = (await response.json()) as EligibilityResponse;
    } catch {
      throw new ServiceUnavailableException(
        'Billing service returned an invalid eligibility response',
      );
    }

    if (
      typeof result.allowed !== 'boolean' ||
      typeof result.balance !== 'number' ||
      !Number.isFinite(result.balance)
    ) {
      throw new ServiceUnavailableException(
        'Billing service returned an invalid eligibility response',
      );
    }
    if (!result.allowed || result.balance <= 0) {
      throw new ForbiddenException(
        result.reason === 'INSUFFICIENT_CREDITS'
          ? 'Insufficient credits'
          : 'Generation is not eligible',
      );
    }
  }
}
