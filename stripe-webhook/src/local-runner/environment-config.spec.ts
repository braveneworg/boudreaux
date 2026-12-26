/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { environmentConfig } from './environment-config.js';
import { getSecrets } from '../lib/secrets.js';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('@aws-sdk/client-ssm', () => ({
  GetParameterCommand: class {},
  SSMClient: class {
    send = send;
  },
}));

const ENVIRONMENT = {
  STRIPE_SECRET_KEY: 'sk_test_fake',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  DATABASE_URL: 'mongodb://localhost:27018/made-up',
};

const SECRETS = {
  stripeSecretKey: 'sk_test_fake',
  stripeWebhookSecret: 'whsec_test',
  databaseUrl: 'mongodb://localhost:27018/made-up',
  webhookIpRanges: '127.0.0.1,::1',
};

describe('environmentConfig', () => {
  describe('loadSecrets', () => {
    it('answers the secrets of the environment, with this machine alone on the allowlist', async () => {
      await expect(environmentConfig(ENVIRONMENT).loadSecrets()).resolves.toEqual(SECRETS);
    });

    it('keeps them where getSecrets finds them, and reads nothing from SSM', async () => {
      await environmentConfig(ENVIRONMENT).loadSecrets();

      expect({ kept: getSecrets(), ssmReads: send.mock.calls }).toEqual({
        kept: SECRETS,
        ssmReads: [],
      });
    });

    it.each(['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'DATABASE_URL'] as const)(
      'rejects by the name alone where %s is not set',
      async (name) => {
        const config = environmentConfig({ ...ENVIRONMENT, [name]: undefined });

        await expect(config.loadSecrets()).rejects.toThrow(
          new Error(`Missing environment variable: ${name}`)
        );
      }
    );

    it('rejects where a name is set to nothing', async () => {
      const config = environmentConfig({ ...ENVIRONMENT, STRIPE_WEBHOOK_SECRET: '' });

      await expect(config.loadSecrets()).rejects.toThrow(
        new Error('Missing environment variable: STRIPE_WEBHOOK_SECRET')
      );
    });

    it('reads the environment again at every call', async () => {
      const environment: Record<string, string | undefined> = { ...ENVIRONMENT };
      const config = environmentConfig(environment);
      await config.loadSecrets();
      environment.STRIPE_WEBHOOK_SECRET = 'whsec_changed';

      await expect(config.loadSecrets()).resolves.toMatchObject({
        stripeWebhookSecret: 'whsec_changed',
      });
    });
  });

  describe('isPaused', () => {
    it('is true where STRIPE_WEBHOOK_PAUSED is exactly "true"', async () => {
      const config = environmentConfig({ ...ENVIRONMENT, STRIPE_WEBHOOK_PAUSED: 'true' });

      await expect(config.isPaused()).resolves.toBe(true);
    });

    it.each([undefined, '', 'false', 'TRUE', '1'])(
      'is false where STRIPE_WEBHOOK_PAUSED is %j',
      async (value) => {
        const config = environmentConfig({ ...ENVIRONMENT, STRIPE_WEBHOOK_PAUSED: value });

        await expect(config.isPaused()).resolves.toBe(false);
      }
    );
  });
});
