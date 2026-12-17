import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider, PaymentRequest, ProviderPaymentRequest, ProviderVerification } from '../payment-provider.interface';

type ZarinpalResponse = { data?: { code?: number; authority?: string; ref_id?: number | string; amount?: number }; errors?: unknown };

@Injectable()
export class ZarinpalProvider implements PaymentProvider {
  readonly id = 'zarinpal';

  constructor(private readonly config: ConfigService) {}

  async createPaymentRequest(request: PaymentRequest): Promise<ProviderPaymentRequest> {
    this.assertConfigured();
    if (request.currency !== 'IRR' || !/^\d+$/.test(request.amount)) {
      throw new ServiceUnavailableException('Zarinpal requires an integer amount in IRR');
    }
    const response = await this.call('/pg/v4/payment/request.json', {
      merchant_id: this.merchantId(),
      amount: Number(request.amount),
      callback_url: request.callbackUrl,
      description: request.description.slice(0, 500),
      metadata: { order_id: request.paymentId },
    });
    const authority = response.data?.authority;
    if (response.data?.code !== 100 || !authority) {
      throw new BadGatewayException('Payment provider could not create the payment request');
    }
    return { authority, redirectUrl: this.getRedirectUrl(authority) };
  }

  getRedirectUrl(authority: string): string {
    const base = this.isSandbox() ? 'https://sandbox.zarinpal.com/pg/StartPay/' : 'https://www.zarinpal.com/pg/StartPay/';
    return `${base}${encodeURIComponent(authority)}`;
  }

  async verifyPayment(authority: string, amount: string, currency: string): Promise<ProviderVerification> {
    this.assertConfigured();
    if (currency !== 'IRR' || !/^\d+$/.test(amount)) {
      throw new ServiceUnavailableException('Zarinpal requires an integer amount in IRR');
    }
    const response = await this.call('/pg/v4/payment/verify.json', {
      merchant_id: this.merchantId(),
      amount: Number(amount),
      authority,
    });
    const code = response.data?.code;
    const reference = response.data?.ref_id;
    return {
      verified: (code === 100 || code === 101) && reference !== undefined,
      providerReference: reference === undefined ? null : String(reference),
      trackingCode: reference === undefined ? null : String(reference),
      ...(response.data?.amount === undefined ? {} : { amount: String(response.data.amount) }),
    };
  }

  private get baseUrl(): string {
    return this.isSandbox()
      ? 'https://sandbox.zarinpal.com'
      : 'https://api.zarinpal.com';
  }

  private isSandbox(): boolean {
    return this.config.get<string>('ZARINPAL_SANDBOX', 'false').toLowerCase() === 'true';
  }

  private merchantId(): string {
    return this.config.get<string>('ZARINPAL_MERCHANT_ID', '').trim();
  }

  private assertConfigured(): void {
    if (!this.merchantId() || !this.config.get<string>('BILLING_PUBLIC_URL', '').trim()) {
      throw new ServiceUnavailableException('Payment provider is not configured');
    }
  }

  private async call(path: string, body: Record<string, unknown>): Promise<ZarinpalResponse> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new BadGatewayException('Payment provider is unavailable');
    }
    if (!response.ok) throw new BadGatewayException('Payment provider request failed');
    try {
      return await response.json() as ZarinpalResponse;
    } catch {
      throw new BadGatewayException('Payment provider returned an invalid response');
    }
  }
}
