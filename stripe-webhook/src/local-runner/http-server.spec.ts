/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { createWebhookServer, MAX_BODY_BYTES, WEBHOOK_PATH } from './http-server.js';

import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import type { Server } from 'node:http';

// The HTTP adapter of the local runner, asked over a real socket on a port
// the system picks. The handler is a stand-in: these cases are about what
// reaches it and what goes back.

const handler = vi.fn<(event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyResultV2>>();

let server: Server;
let origin = '';

const post = (path: string, body: string): Promise<Response> =>
  fetch(`${origin}${path}`, { method: 'POST', headers: { 'Stripe-Signature': 'v1=abc123' }, body });

/** What the handler was handed, with the body decoded. */
const delivered = (): unknown[] =>
  handler.mock.calls.map(([event]) => ({
    signature: event.headers['stripe-signature'],
    sourceIp: event.requestContext.http.sourceIp,
    method: event.requestContext.http.method,
    path: event.rawPath,
    isBase64Encoded: event.isBase64Encoded,
    body: Buffer.from(event.body ?? '', 'base64').toString('utf8'),
  }));

beforeAll(async () => {
  server = createWebhookServer(handler);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The server has no port');
  origin = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  handler.mockResolvedValue({ statusCode: 200, body: 'handled' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('createWebhookServer', () => {
  it('hands a delivery to the handler as the Lambda gets it: raw body, signature, source address', async () => {
    const payload = '{ "id": "evt_1",  "spaced": "as sent" }';

    await post(WEBHOOK_PATH, payload);

    expect(delivered()).toEqual([
      {
        signature: 'v1=abc123',
        sourceIp: '127.0.0.1',
        method: 'POST',
        path: '/webhooks/stripe',
        isBase64Encoded: true,
        body: payload,
      },
    ]);
  });

  it('answers with the status and the body the handler gives', async () => {
    handler.mockResolvedValue({ statusCode: 503, body: 'Paused for maintenance' });

    const response = await post(WEBHOOK_PATH, '{}');

    expect([response.status, await response.text()]).toEqual([503, 'Paused for maintenance']);
  });

  it('answers 200 with the text where the handler gives only text', async () => {
    handler.mockResolvedValue('plain');

    const response = await post(WEBHOOK_PATH, '{}');

    expect([response.status, await response.text()]).toEqual([200, 'plain']);
  });

  it('answers 404 for another path, and hands the handler nothing', async () => {
    const response = await post('/api/stripe/webhook', '{}');

    expect([response.status, handler.mock.calls]).toEqual([404, []]);
  });

  it('answers 404 for a path that only starts as the webhook’s does', async () => {
    const response = await post(`${WEBHOOK_PATH}/more`, '{}');

    expect([response.status, handler.mock.calls]).toEqual([404, []]);
  });

  it('answers 405 for a method other than POST, and hands the handler nothing', async () => {
    const response = await fetch(`${origin}${WEBHOOK_PATH}`);

    expect([response.status, response.headers.get('allow'), handler.mock.calls]).toEqual([
      405,
      'POST',
      [],
    ]);
  });

  it('hands over a body of exactly the size limit', async () => {
    const response = await post(WEBHOOK_PATH, ' '.repeat(MAX_BODY_BYTES));

    expect([response.status, handler.mock.calls.length]).toEqual([200, 1]);
  });

  it('answers 413 for a body over the size limit, and hands the handler nothing', async () => {
    const response = await post(WEBHOOK_PATH, ' '.repeat(MAX_BODY_BYTES + 1));

    expect([response.status, handler.mock.calls]).toEqual([413, []]);
  });

  it('answers 500, and says nothing of the error, where the handler throws', async () => {
    handler.mockRejectedValue(new Error('mongodb://made-up-detail'));

    const response = await post(WEBHOOK_PATH, '{}');

    expect([response.status, await response.text()]).toEqual([500, 'Internal server error']);
  });
});
