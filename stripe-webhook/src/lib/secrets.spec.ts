/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { getSecrets, setSecrets } from './secrets.js';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('@aws-sdk/client-ssm', () => ({
  GetParameterCommand: class {},
  SSMClient: class {
    send = send;
  },
}));

const SECRETS = {
  stripeSecretKey: 'sk_test_fake',
  stripeWebhookSecret: 'whsec_test',
  databaseUrl: 'mongodb://localhost:27017/test',
  webhookIpRanges: '127.0.0.1',
};

describe('setSecrets', () => {
  it('keeps the secrets it is given where getSecrets finds them, and reads nothing from SSM', () => {
    const answered = setSecrets(SECRETS);

    expect({ answered, kept: getSecrets(), ssmReads: send.mock.calls }).toEqual({
      answered: SECRETS,
      kept: SECRETS,
      ssmReads: [],
    });
  });
});
