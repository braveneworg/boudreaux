/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { join } from 'path';

import { TempGitRepo } from './temp-git-repo';

/**
 * How the gate fails, and what it prints. `schema-push-gate.spec.ts` has
 * its decisions.
 *
 * The gate decides whether a deploy must run the index script. It reads the
 * last deployed commit from the `Deployed-Sha:` trailer on the newest
 * release commit (written by deploy.yml's version-bump job) and compares the
 * schema package there against the commit being deployed. These specs build
 * throwaway git repos so every case runs against real history.
 */

const SCRIPT = join(__dirname, 'schema-push-gate.sh');

const SCHEMA_FILE = 'packages/data-models/src/models/artists.ts';
const SCHEMA_V1 = 'export const artist = { indexes: [] };\n';
const SCHEMA_V2 = 'export const artist = { indexes: [index({ slug: 1 })] };\n';

/** What the script answered: its word on stdout, its reasons on stderr. */
interface ScriptResult {
  decision: string;
  status: number;
  stderr: string;
}

const runScript = (repo: TempGitRepo, headSha: string, mainRef: string): ScriptResult => {
  const result = spawnSync('bash', [SCRIPT, headSha, mainRef], {
    cwd: repo.root,
    encoding: 'utf8',
  });
  return {
    decision: (result.stdout ?? '').trim(),
    status: result.status ?? -1,
    stderr: result.stderr ?? '',
  };
};

describe('schema-push-gate.sh, its failures and output', () => {
  let repo: TempGitRepo;

  const runGate = (headSha: string, mainRef = 'main'): ScriptResult =>
    runScript(repo, headSha, mainRef);

  beforeEach(() => {
    repo = new TempGitRepo();
  });

  afterEach(() => {
    repo.dispose();
  });

  it('prints nothing but the decision on stdout', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    repo.release('1.0.0', deployed);
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: index'],
    });

    const result = runGate(head);

    expect(result.decision).toBe('push');
    expect(result.stderr.trim()).not.toBe('');
  });

  it('fails without a decision when the head commit cannot be resolved', () => {
    repo.commit({ files: { [SCHEMA_FILE]: SCHEMA_V1 }, message: ['feat: one'] });

    const result = runGate('0'.repeat(40));

    expect(result.status).not.toBe(0);
    expect(result.decision).toBe('');
  });

  it('fails without a decision when the main ref cannot be resolved', () => {
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });

    const result = runGate(head, 'origin/does-not-exist');

    expect(result.status).not.toBe(0);
    expect(result.decision).toBe('');
  });

  it('fails with usage when called without a head SHA', () => {
    const result = spawnSync('bash', [SCRIPT], { cwd: repo.root, encoding: 'utf8' });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/usage/i);
  });
});
