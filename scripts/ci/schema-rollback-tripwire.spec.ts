/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { join } from 'path';

import { TempGitRepo } from './temp-git-repo';

/**
 * A rollback is code only (ADR-0021): it never touches the indexes. The one
 * thing it cannot undo is a live version that removed or retyped a field or
 * dropped an index, because the older code may need those. The tripwire
 * diffs the schema package between the live and target deployed commits and
 * says `clear` or `blocked`. Additions by the live version are harmless to
 * the older code and pass; anything the target has that the live version
 * lacks is what the live version removed, and blocks. So does a target from
 * before the package: it reads the collections by their old names.
 */

const SCRIPT = join(__dirname, 'schema-rollback-tripwire.sh');
const SCHEMA_PATH = 'packages/data-models/src/models/artists.ts';

const BASE = `import { required } from '../fields';

export const artist = defineModel(
  'Artist',
  'artists',
  {
    slug: required(String),
    name: required(String),
  },
  {
    indexes: [
      index({ slug: 1 }),
    ],
  }
);
`;

const WITH_ADDED_FIELD_AND_INDEX = BASE.replace(
  '    name: required(String),\n',
  '    name: required(String),\n    bio: optional(String),\n'
)
  .replace(
    "import { required } from '../fields';",
    "import { optional, required } from '../fields';"
  )
  .replace('      index({ slug: 1 }),\n', '      index({ slug: 1 }),\n      index({ name: 1 }),\n');

const WITH_REMOVED_FIELD = BASE.replace('    name: required(String),\n', '');

const WITH_RETYPED_FIELD = BASE.replace('name: required(String)', 'name: required(Int64)');

const WITH_DROPPED_INDEX = BASE.replace('      index({ slug: 1 }),\n', '');

const WITH_RENAMED_COLLECTION = BASE.replace("'artists'", "'performers'");

const WITH_COMMENTS = BASE.replace(
  'export const artist',
  '/**\n * The artist roster,\n * as stored.\n */\n// One per act\nexport const artist'
);

/** What the script answered: its word on stdout, its reasons on stderr. */
interface ScriptResult {
  decision: string;
  status: number;
  stderr: string;
}

const runTripwire = (repo: TempGitRepo, liveSha: string, targetSha: string): ScriptResult => {
  const result = spawnSync('bash', [SCRIPT, liveSha, targetSha], {
    cwd: repo.root,
    encoding: 'utf8',
  });
  return {
    decision: (result.stdout ?? '').trim(),
    status: result.status ?? -1,
    stderr: result.stderr ?? '',
  };
};

describe('schema-rollback-tripwire.sh', () => {
  let repo: TempGitRepo;

  const commit = (files: Record<string, string>, message: string): string =>
    repo.commit({ files, message: [message] });

  const commitSchema = (contents: string): string =>
    commit({ [SCHEMA_PATH]: contents }, 'feat: schema');

  const run = (liveSha: string, targetSha: string): ScriptResult =>
    runTripwire(repo, liveSha, targetSha);

  beforeEach(() => {
    repo = new TempGitRepo();
  });

  afterEach(() => {
    repo.dispose();
  });

  it('is clear when the schema did not change between the two versions', () => {
    const target = commitSchema(BASE);
    const live = commit({ 'src/page.tsx': 'export {};\n' }, 'feat: ui');

    expect(run(live, target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('is clear when the live version only added fields and indexes', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_ADDED_FIELD_AND_INDEX);

    expect(run(live, target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('is clear when only comments were removed', () => {
    const target = commitSchema(WITH_COMMENTS);
    const live = commitSchema(BASE);

    expect(run(live, target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('blocks when the live version removed a field the target has', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_REMOVED_FIELD);

    const result = run(live, target);

    expect(result).toMatchObject({ decision: 'blocked', status: 0 });
    expect(result.stderr).toMatch(/\+\s+name: required\(String\)/);
  });

  it('blocks when the live version changed a field’s type', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_RETYPED_FIELD);

    expect(run(live, target)).toMatchObject({ decision: 'blocked', status: 0 });
  });

  it('blocks when the live version dropped an index the target has', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_DROPPED_INDEX);

    expect(run(live, target)).toMatchObject({ decision: 'blocked', status: 0 });
  });

  it('blocks when the live version stores a model in another collection', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_RENAMED_COLLECTION);

    expect(run(live, target)).toMatchObject({ decision: 'blocked', status: 0 });
  });

  // `latest` carries no version tag after a deploy that failed half-way.
  it('blocks a target from before the schema package when the live version is unknown', () => {
    const target = commit({ 'prisma/schema.prisma': 'model Artist {}\n' }, 'feat: prisma');

    expect(run('', target)).toMatchObject({ decision: 'blocked', status: 0 });
  });

  it('clears any later target when the live version is unknown', () => {
    const target = commitSchema(BASE);

    expect(run('', target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('blocks when the target is from before the schema package', () => {
    const target = commit({ 'prisma/schema.prisma': 'model Artist {}\n' }, 'feat: prisma');
    const live = commitSchema(BASE);

    const result = run(live, target);

    expect(result).toMatchObject({ decision: 'blocked', status: 0 });
    expect(result.stderr).toMatch(/old names/);
  });

  it('is clear when the live version only removed specs of the schema package', () => {
    const spec = 'packages/data-models/src/kit.spec.ts';
    const target = commit({ [SCHEMA_PATH]: BASE, [spec]: 'it("x");\n' }, 'feat: schema');
    const live = commit({ [spec]: '' }, 'test: fewer specs');

    expect(run(live, target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('is clear when rolling forward would be the destructive direction', () => {
    // The target removed a field relative to live: rolling back to it is the
    // same shape as a forward deploy of that removal, which the forward deploy
    // allows. Only what the target has and live lacks counts.
    const target = commitSchema(WITH_REMOVED_FIELD);
    const live = commitSchema(BASE);

    expect(run(live, target)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('is clear when the live and target commits are the same', () => {
    const sha = commitSchema(BASE);

    expect(run(sha, sha)).toMatchObject({ decision: 'clear', status: 0 });
  });

  it('fails without a decision when a commit cannot be resolved', () => {
    const target = commitSchema(BASE);

    const result = run('f'.repeat(40), target);

    expect(result.status).not.toBe(0);
    expect(result.decision).toBe('');
  });

  it('prints the schema diff on stderr so the run summary can show it', () => {
    const target = commitSchema(BASE);
    const live = commitSchema(WITH_REMOVED_FIELD);

    expect(run(live, target).stderr).toMatch(/models\/artists\.ts/);
  });
});
