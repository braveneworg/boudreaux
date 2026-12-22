/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { ParameterNotFound } from '@aws-sdk/client-ssm';

import type * as WebhookPause from './webhook-pause.js';
import type * as ClientSsm from '@aws-sdk/client-ssm';

const send = vi.fn();

vi.mock('@aws-sdk/client-ssm', async (importOriginal) => ({
  ...(await importOriginal<typeof ClientSsm>()),
  SSMClient: class {
    send = send;
  },
}));

const PATH = '/fakefour/stripe/webhook-paused';
const NOW = 1_766_400_000_000;

const holding = (value: string): void => {
  send.mockResolvedValueOnce({ Parameter: { Value: value } });
};

/** The module keeps what it read between calls, so each case loads a fresh copy. */
const freshPause = async (): Promise<typeof WebhookPause> => {
  vi.resetModules();
  return import('./webhook-pause.js');
};

describe('isWebhookPaused', () => {
  beforeEach(() => {
    // A case may leave an answer unread; `clearMocks` keeps queued answers.
    send.mockReset();
    process.env.SSM_PATH_STRIPE_WEBHOOK_PAUSED = PATH;
  });

  afterEach(() => {
    delete process.env.SSM_PATH_STRIPE_WEBHOOK_PAUSED;
  });

  it('is paused while the parameter holds true', async () => {
    holding('true');
    const { isWebhookPaused } = await freshPause();

    await expect(isWebhookPaused(NOW)).resolves.toBe(true);
  });

  it('reads the parameter the template names', async () => {
    holding('true');
    const { isWebhookPaused } = await freshPause();

    await isWebhookPaused(NOW);

    expect(send.mock.calls[0]?.[0].input).toEqual({ Name: PATH });
  });

  it.each(['false', 'TRUE', 'yes', ''])(
    'is not paused while the parameter holds %j',
    async (value) => {
      holding(value);
      const { isWebhookPaused } = await freshPause();

      await expect(isWebhookPaused(NOW)).resolves.toBe(false);
    }
  );

  it('is not paused when the parameter was never made', async () => {
    send.mockRejectedValueOnce(new ParameterNotFound({ message: 'not found', $metadata: {} }));
    const { isWebhookPaused } = await freshPause();

    await expect(isWebhookPaused(NOW)).resolves.toBe(false);
  });

  it('fails when the parameter cannot be read', async () => {
    send.mockRejectedValueOnce(new Error('AccessDenied'));
    const { isWebhookPaused } = await freshPause();

    await expect(isWebhookPaused(NOW)).rejects.toThrow('AccessDenied');
  });

  it('fails when the template names no parameter', async () => {
    delete process.env.SSM_PATH_STRIPE_WEBHOOK_PAUSED;
    const { isWebhookPaused } = await freshPause();

    await expect(isWebhookPaused(NOW)).rejects.toThrow('SSM_PATH_STRIPE_WEBHOOK_PAUSED');
  });

  it('answers from what it read for a minute', async () => {
    holding('true');
    holding('false');
    const { isWebhookPaused } = await freshPause();

    const answers = [await isWebhookPaused(NOW), await isWebhookPaused(NOW + 59_999)];

    expect([answers, send.mock.calls.length]).toEqual([[true, true], 1]);
  });

  it('reads the parameter again after a minute', async () => {
    holding('true');
    holding('false');
    const { isWebhookPaused } = await freshPause();

    const answers = [await isWebhookPaused(NOW), await isWebhookPaused(NOW + 60_000)];

    expect([answers, send.mock.calls.length]).toEqual([[true, false], 2]);
  });
});
