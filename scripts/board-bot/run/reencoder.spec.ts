/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { EventEmitter } from 'node:events';

import { localReencoder, reencoderSettings } from './reencoder';

import type { Storage } from './place';

const { started } = vi.hoisted(() => ({
  started: [] as Array<{ jobs: string[]; end: () => void }>,
}));

vi.mock('node:child_process', () => ({
  spawn: () => {
    const jobs: string[] = [];
    const worker = Object.assign(new EventEmitter(), {
      stdin: Object.assign(new EventEmitter(), { write: (line: string) => jobs.push(line) }),
      kill: () => worker.emit('exit'),
    });
    started.push({ jobs, end: () => worker.emit('exit') });
    return worker;
  },
}));

const STORAGE: Storage = {
  isLocal: true,
  region: 'us-east-1',
  accessKeyId: 'not-a-key',
  secretAccessKey: 'not-a-secret',
  mediaBucket: 'media',
  uploadsBucket: 'uploads',
};

describe('reencoderSettings', () => {
  it('names the storage, and passes on nothing else of this shell but where programs are', () => {
    vi.stubEnv('DATABASE_URL', 'mongodb://elsewhere.example.net/live');

    const settings = reencoderSettings(STORAGE, 'http://127.0.0.1:4999');
    vi.unstubAllEnvs();

    expect(Object.keys(settings).sort()).toEqual([
      'AWS_ACCESS_KEY_ID',
      'AWS_ENDPOINT_URL_S3',
      'AWS_REGION',
      'AWS_REQUEST_CHECKSUM_CALCULATION',
      'AWS_SECRET_ACCESS_KEY',
      'HOME',
      'NODE_ENV',
      'PATH',
      'TMPDIR',
    ]);
    expect(settings.AWS_ENDPOINT_URL_S3).toBe('http://127.0.0.1:4999');
  });

  it('leaves the real storage where it is', () => {
    const settings = reencoderSettings({ ...STORAGE, isLocal: false }, 'http://127.0.0.1:4999');

    expect(settings).not.toHaveProperty('AWS_ENDPOINT_URL_S3');
  });
});

describe('localReencoder', () => {
  beforeEach(() => {
    started.length = 0;
  });

  it('gives one worker every job', async () => {
    const reencoder = localReencoder(STORAGE, () => 'http://127.0.0.1:4999');

    await reencoder.run({ id: 1 });
    await reencoder.run({ id: 2 });

    expect(started.map(({ jobs }) => jobs)).toEqual([['{"id":1}\n', '{"id":2}\n']]);
  });

  it('starts another one for the next job when the worker has ended', async () => {
    const reencoder = localReencoder(STORAGE, () => 'http://127.0.0.1:4999');
    await reencoder.run({ id: 1 });

    started.at(0)?.end();
    await reencoder.run({ id: 2 });

    expect(started.map(({ jobs }) => jobs)).toEqual([['{"id":1}\n'], ['{"id":2}\n']]);
  });
});
