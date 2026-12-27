/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createInterface } from 'node:readline';

import { safeMessage } from './safe-message';

/**
 * The re-encode Lambda on this machine: reads a job a line and runs each
 * with the Lambda's own handler, which reports to the site that asked. A
 * program of its own, so that the handler finds in its environment what it
 * finds in AWS, the storage's settings and nothing else.
 */

// Not a literal, so the root project does not type check the Lambda's package:
// it has dependencies, and a configuration, of its own.
const HANDLER = new URL('../../../submission-reencoder/src/handler.ts', import.meta.url).href;

interface Handler {
  runLambda: (job: unknown) => Promise<unknown>;
}

const isHandler = (loaded: unknown): loaded is Handler =>
  typeof loaded === 'object' &&
  loaded !== null &&
  'runLambda' in loaded &&
  typeof loaded.runLambda === 'function';

const loaded: unknown = await import(HANDLER);
if (!isHandler(loaded)) throw new Error('The re-encoder has no runLambda');

for await (const line of createInterface({ input: process.stdin })) {
  // Not waited for: several files are re-encoded at once. A refusal is
  // reported to the site, and a job itself holds a key, so neither is printed.
  loaded.runLambda(JSON.parse(line)).catch((error: unknown) => {
    console.error('A re-encode failed:', safeMessage(error));
  });
}
