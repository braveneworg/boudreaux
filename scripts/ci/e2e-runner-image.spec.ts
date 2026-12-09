/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The E2E jobs name their runner image. `ubuntu-latest` is a moving label:
 * when GitHub pointed it at Ubuntu 26.04, `playwright install chromium`
 * refused the image ("Playwright does not support chromium on
 * ubuntu26.04-x64") and every shard failed before a single test ran. These
 * assertions pin that the build and the shards run on one fixed image, so
 * the next move of the label cannot do it again. Raise the image here and in
 * ci.yml together, once the installed Playwright supports the new one.
 */

const E2E_RUNNER_IMAGE = 'ubuntu-24.04';

const workflow = readFileSync(
  join(__dirname, '..', '..', '.github', 'workflows', 'ci.yml'),
  'utf8'
);

/** The text of one job, from its key line to the next top-level job key. */
const jobBlock = (jobId: string): string => {
  const start = workflow.indexOf(`\n  ${jobId}:\n`);
  if (start === -1) {
    return '';
  }
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

/** The `runs-on` value of one job. */
const runnerOf = (jobId: string): string | undefined =>
  jobBlock(jobId).match(/^ {4}runs-on: (.+)$/m)?.[1];

describe('ci.yml E2E runner image', () => {
  it('runs the E2E shards on a fixed image', () => {
    expect(runnerOf('e2e')).toBe(E2E_RUNNER_IMAGE);
  });

  it('builds the E2E server on the image the shards run it on', () => {
    expect(runnerOf('build-e2e')).toBe(E2E_RUNNER_IMAGE);
  });
});
