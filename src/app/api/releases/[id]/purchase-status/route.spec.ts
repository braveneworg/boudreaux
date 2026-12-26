/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { GET } from './route';

// Mock rate limiting to pass through
vi.mock('@/lib/decorators/with-rate-limit', () => ({
  withRateLimit:
    (_limiter: unknown, _limit: number) =>
    (handler: (...args: unknown[]) => unknown) =>
    (req: unknown, ctx: unknown) =>
      handler(req, ctx),
  extractClientIp: () => '127.0.0.1',
}));
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  pollingLimiter: {},
  POLLING_LIMIT: 60,
}));

const mockFindBySessionId = vi.fn();
const mockCreate = vi.fn();

vi.mock('@/lib/repositories/purchase-repository', () => ({
  PurchaseRepository: {
    findBySessionId: (...args: unknown[]) => mockFindBySessionId(...args),
    create: (...args: unknown[]) => mockCreate(...args),
  },
}));

// The route reads neither Stripe nor the repository's `create`. Both are stood in
// for so that the case below fails if it ever does again (ADR-0038).
const mockStripeSessionsRetrieve = vi.fn();

vi.mock('@/lib/stripe', () => ({
  stripe: {
    checkout: {
      sessions: {
        retrieve: (...args: unknown[]) => mockStripeSessionsRetrieve(...args),
      },
    },
  },
}));

const makeRequest = (sessionId?: string) => {
  const url = `http://localhost/api/releases/release-123/purchase-status${sessionId ? `?sessionId=${sessionId}` : ''}`;
  return new NextRequest(url);
};

const makeContext = (id = 'release-123') => ({
  params: Promise.resolve({ id }),
});

describe('GET /api/releases/[id]/purchase-status', () => {
  beforeEach(() => {
    // Global clearMocks resets call history but NOT mockResolvedValue
    // implementations, so a prior test's "paid" Stripe/purchase stub would leak
    // into a test that only stubs findBySessionId — flipping confirmed:false →
    // true depending on run order. Reset the data mocks to a clean slate.
    mockFindBySessionId.mockReset();
    mockCreate.mockReset();
    mockStripeSessionsRetrieve.mockReset();
  });

  it('returns 400 with missing_session_id when sessionId is absent', async () => {
    const request = makeRequest();
    const response = await GET(request, makeContext());

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json).toEqual({ error: 'missing_session_id' });
  });

  it('returns 200 with confirmed: false and no-store header when purchase is not found', async () => {
    mockFindBySessionId.mockResolvedValue(null);

    const request = makeRequest('cs_test_notfound');
    const response = await GET(request, makeContext());

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ confirmed: false });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockFindBySessionId).toHaveBeenCalledWith('cs_test_notfound');
  });

  it('returns 200 with confirmed: true when a purchase record exists', async () => {
    mockFindBySessionId.mockResolvedValue({
      id: 'purchase-abc',
      stripeSessionId: 'cs_test_found',
    });

    const request = makeRequest('cs_test_found');
    const response = await GET(request, makeContext());

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ confirmed: true });
    expect(mockFindBySessionId).toHaveBeenCalledWith('cs_test_found');
  });

  it('returns 400 with invalid_session_id when sessionId has invalid format', async () => {
    const request = makeRequest('invalid-session-id');
    const response = await GET(request, makeContext());

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json).toEqual({ error: 'invalid_session_id' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mockFindBySessionId).not.toHaveBeenCalled();
  });

  it('returns 400 for session ID with SQL injection attempt', async () => {
    const request = makeRequest("cs_test_'; DROP TABLE purchases; --");
    const response = await GET(request, makeContext());

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json).toEqual({ error: 'invalid_session_id' });
  });

  it('confirms nothing, asks Stripe nothing and stores nothing for a paid checkout no purchase is stored for', async () => {
    mockFindBySessionId.mockResolvedValue(null);
    mockStripeSessionsRetrieve.mockResolvedValue({
      id: 'cs_test_paid',
      payment_status: 'paid',
      metadata: { type: 'release_purchase', userId: 'user-1', releaseId: 'release-123' },
      payment_intent: 'pi_test_paid',
      amount_total: 500,
      currency: 'usd',
    });

    const response = await GET(makeRequest('cs_test_paid'), makeContext());

    expect({
      answer: await response.json(),
      stripeReads: mockStripeSessionsRetrieve.mock.calls,
      stored: mockCreate.mock.calls,
    }).toEqual({ answer: { confirmed: false }, stripeReads: [], stored: [] });
  });
});
