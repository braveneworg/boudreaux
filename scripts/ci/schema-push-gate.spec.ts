/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { join } from 'path';

import { TempGitRepo } from './temp-git-repo';

/**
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

describe('schema-push-gate.sh', () => {
  let repo: TempGitRepo;

  const release = (version: string, deployedSha?: string): string =>
    repo.release(version, deployedSha);

  const runGate = (headSha: string, mainRef = 'main'): ScriptResult =>
    runScript(repo, headSha, mainRef);

  beforeEach(() => {
    repo = new TempGitRepo();
  });

  afterEach(() => {
    repo.dispose();
  });

  it('skips when no release commit carries a Deployed-Sha marker yet', () => {
    repo.commit({ files: { [SCHEMA_FILE]: SCHEMA_V1 }, message: ['feat: one'] });
    release('1.0.0');
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: add slug index'],
    });

    const result = runGate(head);

    expect(result).toMatchObject({ decision: 'skip', status: 0 });
    expect(result.stderr).toMatch(/Deployed-Sha/);
  });

  it('skips when the history has no release commit at all', () => {
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: first'],
    });

    expect(runGate(head)).toMatchObject({ decision: 'skip', status: 0 });
  });

  it('skips when the schema is identical at the deployed commit and the new head', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', deployed);
    const head = repo.commit({ files: { 'src/page.tsx': 'export {};\n' }, message: ['feat: ui'] });

    const result = runGate(head);

    expect(result).toMatchObject({ decision: 'skip', status: 0 });
    expect(result.stderr).toContain(deployed);
  });

  it('skips when only the specs of the schema package changed', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', deployed);
    const head = repo.commit({
      files: {
        'packages/data-models/src/kit.spec.ts': 'export {};\n',
        'packages/data-models/src/models/artists.spec.ts': 'export {};\n',
      },
      message: ['test: specs'],
    });

    expect(runGate(head)).toMatchObject({ decision: 'skip', status: 0 });
  });

  it('pushes when the schema changed since the deployed commit', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', deployed);
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: add slug index'],
    });

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('pushes a schema change that landed before the release commit but after the deployed commit', () => {
    // PR B merges while PR A's deploy is in flight: A's release commit sits on
    // top of B, but only A was deployed. B's schema must still be pushed.
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: A'],
    });
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: B adds an index'],
    });
    release('1.0.0', deployed);

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('reads the marker from the newest release commit', () => {
    const first = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', first);
    const second = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: add slug index'],
    });
    release('1.1.0', second);
    const head = repo.commit({ files: { 'README.md': 'hi\n' }, message: ['docs: readme'] });

    expect(runGate(head)).toMatchObject({ decision: 'skip', status: 0 });
  });

  it('falls back to an older marker when the newest release commit has none', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', deployed);
    repo.commit({ files: { [SCHEMA_FILE]: SCHEMA_V2 }, message: ['feat: index'] });
    release('1.1.0');
    const head = repo.commit({ files: { 'README.md': 'hi\n' }, message: ['docs: readme'] });

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('ignores a release-looking commit that the release bot did not author', () => {
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    release('1.0.0', deployed);
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: add slug index'],
    });
    repo.commit({
      author: 'human',
      message: ['chore(release): v9.9.9 [skip ci]', `Deployed-Sha: ${head}`],
    });

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('pushes when the marker names a commit the clone does not have', () => {
    repo.commit({ files: { [SCHEMA_FILE]: SCHEMA_V1 }, message: ['feat: one'] });
    release('1.0.0', 'f'.repeat(40));
    const head = repo.commit({ files: { 'README.md': 'hi\n' }, message: ['docs: readme'] });

    const result = runGate(head);

    expect(result).toMatchObject({ decision: 'push', status: 0 });
    expect(result.stderr).toMatch(/not found|unknown/i);
  });

  it('pushes when the marker is not a commit SHA', () => {
    repo.commit({ files: { [SCHEMA_FILE]: SCHEMA_V1 }, message: ['feat: one'] });
    release('1.0.0', 'not-a-sha');
    const head = repo.commit({ files: { 'README.md': 'hi\n' }, message: ['docs: readme'] });

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('pushes when the deployed commit is from before the schema package', () => {
    const deployed = repo.commit({
      files: { 'prisma/schema.prisma': 'model Artist {}\n' },
      message: ['chore: init'],
    });
    release('1.0.0', deployed);
    const head = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: schema'],
    });

    expect(runGate(head)).toMatchObject({ decision: 'push', status: 0 });
  });

  it('pushes when a rollback redeploys an older schema', () => {
    const old = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V1 },
      message: ['feat: one'],
    });
    const deployed = repo.commit({
      files: { [SCHEMA_FILE]: SCHEMA_V2 },
      message: ['feat: add slug index'],
    });
    release('1.0.0', deployed);

    expect(runGate(old)).toMatchObject({ decision: 'push', status: 0 });
  });
});
