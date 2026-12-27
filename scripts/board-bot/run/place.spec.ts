/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dockerPlace, livePlace } from './place';

const LIVE_VALUES = {
  DATABASE_URL: 'mongodb+srv://placeholder.example.net/site',
  AWS_REGION: 'us-west-2',
  AWS_ACCESS_KEY_ID: 'placeholder-id',
  AWS_SECRET_ACCESS_KEY: 'placeholder-key',
  AWS_S3_BUCKET_NAME: 'media',
  SUBMISSION_UPLOADS_BUCKET: 'uploads',
};

describe('dockerPlace', () => {
  it('is the Docker database, whatever the shell or an env file names', () => {
    vi.stubEnv('DATABASE_URL', 'mongodb://elsewhere.example.net/live');

    expect(dockerPlace.databaseUrl).toBe(
      'mongodb://localhost:27018/boudreaux-board-bot?replicaSet=rs0'
    );
    expect(dockerPlace.isLive).toBe(false);

    vi.unstubAllEnvs();
  });

  it('keeps its files on this machine', () => {
    expect(dockerPlace.storage.isLocal).toBe(true);
  });
});

describe('livePlace', () => {
  it('takes the database and the storage from the values it is given', () => {
    expect(livePlace(LIVE_VALUES)).toEqual({
      isLive: true,
      databaseUrl: 'mongodb+srv://placeholder.example.net/site',
      storage: {
        isLocal: false,
        region: 'us-west-2',
        accessKeyId: 'placeholder-id',
        secretAccessKey: 'placeholder-key',
        mediaBucket: 'media',
        uploadsBucket: 'uploads',
      },
    });
  });

  it('reads the media bucket under its older name too', () => {
    const { AWS_S3_BUCKET_NAME: _unused, ...others } = LIVE_VALUES;

    expect(livePlace({ ...others, S3_BUCKET: 'media-old' }).storage.mediaBucket).toBe('media-old');
  });

  it('names what is missing, and quotes no value', () => {
    const { SUBMISSION_UPLOADS_BUCKET: _unused, ...others } = LIVE_VALUES;
    const attempt = (): unknown => livePlace({ ...others, AWS_SECRET_ACCESS_KEY: ' ' });

    expect(attempt).toThrow('AWS_SECRET_ACCESS_KEY, SUBMISSION_UPLOADS_BUCKET');
    expect(attempt).not.toThrow(/placeholder/);
  });

  it.each([
    'mongodb://localhost:27018/x',
    'mongodb://name:placeholder@127.0.0.1/x',
    'mongodb://[::1]/x',
  ])('refuses %s: --live means the live database', (address) => {
    expect(() => livePlace({ ...LIVE_VALUES, DATABASE_URL: address })).toThrow(
      'DATABASE_URL names a database on this machine'
    );
  });
});
