import { ConfigService } from '@nestjs/config';
import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BillingEligibilityService } from './billing-eligibility.service';

describe('BillingEligibilityService', () => {
  const config = { get: vi.fn((key: string, fallback: unknown) => fallback) };
  let service: BillingEligibilityService;

  beforeEach(() => {
    vi.restoreAllMocks();
    service = new BillingEligibilityService(config as unknown as ConfigService);
  });

  it('allows a user with a positive balance and sends the JWT-derived user id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ allowed: true, balance: 500 }), {
          status: 200,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await service.assertEligible('user-123');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3004/api/internal/billing/check-eligibility',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ userId: 'user-123' }),
      }),
    );
  });

  it('rejects zero balance', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({
              allowed: false,
              balance: 0,
              reason: 'INSUFFICIENT_CREDITS',
            }),
            { status: 200 },
          ),
        ),
    );
    await expect(service.assertEligible('user-123')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('fails closed when billing is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connection refused')),
    );
    await expect(service.assertEligible('user-123')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
