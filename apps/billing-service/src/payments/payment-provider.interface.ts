export interface PaymentRequest {
  paymentId: string;
  amount: string;
  currency: string;
  description: string;
  callbackUrl: string;
}

export interface ProviderPaymentRequest {
  authority: string;
  redirectUrl: string;
}

export interface ProviderVerification {
  verified: boolean;
  providerReference: string | null;
  trackingCode: string | null;
  amount?: string;
}

export interface PaymentProvider {
  readonly id: string;
  createPaymentRequest(request: PaymentRequest): Promise<ProviderPaymentRequest>;
  getRedirectUrl(authority: string): string;
  verifyPayment(authority: string, amount: string, currency: string): Promise<ProviderVerification>;
}
