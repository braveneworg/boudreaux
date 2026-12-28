/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

import { shellBasics } from './shell-basics';

import type { Storage } from './place';

const WORKER = path.join(import.meta.dirname, 'reencode-worker.ts');

/** The re-encode Lambda, run on this machine. */
export interface Reencoder {
  /** Hands over a job. The site hears from the re-encoder itself how it went. */
  run: (job: unknown) => Promise<void>;
  stop: () => void;
}

/** What the re-encoder finds in its environment: the storage, as the Lambda's role gives it. */
export const reencoderSettings = (
  { isLocal, region, accessKeyId, secretAccessKey }: Storage,
  storageUrl: string
): NodeJS.ProcessEnv => ({
  ...shellBasics(),
  NODE_ENV: 'production',
  AWS_REGION: region,
  AWS_ACCESS_KEY_ID: accessKeyId,
  AWS_SECRET_ACCESS_KEY: secretAccessKey,
  // Or the SDK sends a file in checksummed chunks, which the stand-in does not take apart.
  AWS_REQUEST_CHECKSUM_CALCULATION: 'WHEN_REQUIRED',
  ...(isLocal && { AWS_ENDPOINT_URL_S3: storageUrl }),
});

/**
 * Starts the re-encoder with the first job it is given. The deployed Lambda
 * will not do: it reports to the live site, which knows nothing of the
 * bot's jobs and signs with another secret (ADR-0042).
 *
 * @param storageUrl - Where the storage answers when it is on this machine.
 */
export const localReencoder = (storage: Storage, storageUrl: () => string): Reencoder => {
  let worker: ChildProcess | undefined;

  const start = (): ChildProcess => {
    const started = spawn(process.execPath, ['--import', 'tsx', WORKER], {
      env: reencoderSettings(storage, storageUrl()),
      // Its own log is the Lambda's, for CloudWatch; what fails comes on the error output.
      stdio: ['pipe', 'ignore', 'inherit'],
    });
    // The next job starts another. The files it was at are not posted, and are tried again.
    const forget = (): void => {
      if (worker === started) worker = undefined;
    };
    started.once('exit', forget);
    started.once('error', forget);
    started.stdin?.on('error', forget);
    return started;
  };

  return {
    run: async (job) => {
      worker ??= start();
      worker.stdin?.write(`${JSON.stringify(job)}\n`);
    },
    stop: () => {
      worker?.kill();
      worker = undefined;
    },
  };
};
