/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Where the bots' pictures and clips are kept. */
export interface Storage {
  /** Whether the bot serves it itself, from a folder on this machine. */
  isLocal: boolean;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** What the public is served from. */
  mediaBucket: string;
  /** What is uploaded, and waits there until a message with it is public. */
  uploadsBucket: string;
}

/** The database and the storage of one run. */
export interface Place {
  isLive: boolean;
  databaseUrl: string;
  storage: Storage;
}

/**
 * The Docker Mongo from `pnpm run e2e:docker:up`, in a database of the
 * bot's own, and a folder for the files. It is written here and read from
 * nowhere: the env files name live databases, so a run without `--live`
 * must not be able to reach one through them.
 */
export const dockerPlace: Place = {
  isLive: false,
  databaseUrl: 'mongodb://localhost:27018/boudreaux-board-bot?replicaSet=rs0',
  storage: {
    isLocal: true,
    region: 'us-east-1',
    accessKeyId: 'not-a-key',
    secretAccessKey: 'not-a-secret',
    mediaBucket: 'board-bot-media',
    uploadsBucket: 'board-bot-uploads',
  },
};

const THIS_MACHINE = ['localhost', '127.0.0.1', '[::1]'];

/** Whether an address names this machine, with or without a user and a password in it. */
const isThisMachine = (databaseUrl: string): boolean => {
  const [hosts = ''] = databaseUrl.replace(/^[a-z+]+:\/\//, '').split('/');
  const [firstHost = ''] = (hosts.split('@').at(-1) ?? '').split(',');
  return THIS_MACHINE.some((name) => firstHost === name || firstHost.startsWith(`${name}:`));
};

/**
 * The live database and storage, from an env file's values.
 *
 * @throws When a value is missing, naming each by its setting and never by
 *   its value, or when the database is on this machine.
 */
export const livePlace = (values: Readonly<Record<string, string | undefined>>): Place => {
  const given = new Map(Object.entries(values).map(([name, value]) => [name, value?.trim()]));
  const missing: string[] = [];
  const valueOf = (name: string, otherName = name): string => {
    const value = given.get(name) || given.get(otherName);
    if (!value) missing.push(name);
    return value ?? '';
  };

  const place: Place = {
    isLive: true,
    databaseUrl: valueOf('DATABASE_URL'),
    storage: {
      isLocal: false,
      region: valueOf('AWS_REGION'),
      accessKeyId: valueOf('AWS_ACCESS_KEY_ID'),
      secretAccessKey: valueOf('AWS_SECRET_ACCESS_KEY'),
      mediaBucket: valueOf('AWS_S3_BUCKET_NAME', 'S3_BUCKET'),
      uploadsBucket: valueOf('SUBMISSION_UPLOADS_BUCKET'),
    },
  };

  if (missing.length > 0) {
    throw new Error(`A live run needs these settings in .env.local or .env: ${missing.join(', ')}`);
  }
  if (isThisMachine(place.databaseUrl)) {
    throw new Error('DATABASE_URL names a database on this machine: leave --live out');
  }
  return place;
};
