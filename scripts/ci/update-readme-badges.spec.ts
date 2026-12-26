/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { refreshMetricsContent } from '../check-coverage-regression';

/**
 * The README's badges are written on a push to main, where no unit test
 * runs. So the coverage figure is the committed one: the Lines row of
 * COVERAGE_METRICS.md, the baseline scripts/check-coverage-regression.ts
 * holds every pull request to. `gh` is a stub here; no gist is touched.
 */

const SCRIPT = join(__dirname, 'update-readme-badges.sh');
const COVERAGE_GIST = 'fake-coverage-gist';
const VERSION_GIST = 'fake-version-gist';

/** The two calls the script makes, less the local file each one ends with. */
const COVERAGE_CALL = `gist edit ${COVERAGE_GIST} --filename coverage-badge.json`;
const VERSION_CALL = `gist edit ${VERSION_GIST} --filename version-badge.json`;

/**
 * Records each `gh gist edit <id> --filename <name> <file>` without its last
 * argument, and keeps a copy of that file as `<id>.json`. Fails for every
 * gist id in FAIL_GISTS.
 */
const GH_STUB = `printf '%s %s %s %s %s\\n' "$1" "$2" "$3" "$4" "$5" >> "$STUB_DIR/gh-calls"
case " \${FAIL_GISTS:-} " in
  *" $3 "*) exit 1 ;;
esac
cp "$6" "$STUB_DIR/$3.json"
`;

/** COVERAGE_METRICS.md as the repository keeps it: a summary, then a history. */
const metricsFile = (linesRow: string[]): string =>
  [
    '## Current Coverage Summary',
    '',
    '| Metric     | Coverage |',
    '| ---------- | -------- |',
    '| Statements | 98.65%   |',
    '| Branches   | 95.39%   |',
    '| Functions  | 98.65%   |',
    ...linesRow,
    '',
    '**Last Updated:** 2026-09-26',
    '',
    '## Coverage History',
    '',
    '| Date       | Statements | Branches | Functions | Lines  | Notes    |',
    '| ---------- | ---------- | -------- | --------- | ------ | -------- |',
    '| 2026-07-18 | 91.11%     | 91.12%   | 91.13%    | 91.14% | Baseline |',
  ].join('\n');

const withLines = (lines: string): string => metricsFile([`| Lines      | ${lines}%   |`]);

/** Holds the stubbed commands and stands in for the repository's root. */
let workDir: string;

const run = ({
  args = [COVERAGE_GIST, VERSION_GIST, workDir],
  env = {},
}: { args?: string[]; env?: Record<string, string> } = {}): {
  status: number | null;
  output: string;
} => {
  const result = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${workDir}:${process.env.PATH ?? ''}`,
      NODE_ENV: 'test',
      STUB_DIR: workDir,
      BADGE_RETRY_SECONDS: '0',
      ...env,
    },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

/** Every `gh` call the script made, in order; none when it made none. */
const ghCalls = (): string[] => {
  const log = join(workDir, 'gh-calls');
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
};

/** The badge the stubbed `gh` was last handed for one gist. */
const badgeOf = (gist: string): unknown => {
  const file = join(workDir, `${gist}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
};

const writeRepoFile = (name: string, content: string): void => {
  writeFileSync(join(workDir, name), content);
};

const stubCommand = (name: string, script: string): void => {
  writeFileSync(join(workDir, name), `#!/usr/bin/env bash\n${script}`);
  chmodSync(join(workDir, name), 0o755);
};

describe('update-readme-badges.sh', () => {
  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'update-readme-badges-spec-'));
    writeRepoFile('COVERAGE_METRICS.md', withLines('99.08'));
    writeRepoFile('package.json', JSON.stringify({ name: 'fake', version: '5.0.0' }));
    stubCommand('gh', GH_STUB);
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('writes the committed Lines baseline to coverage-badge.json in the coverage gist', () => {
    const { status } = run();

    expect(status).toBe(0);
    expect(ghCalls()).toContain(COVERAGE_CALL);
    expect(badgeOf(COVERAGE_GIST)).toEqual({
      schemaVersion: 1,
      label: 'coverage',
      message: '99.08%',
      color: 'brightgreen',
    });
  });

  it('writes the package version to version-badge.json in the version gist', () => {
    const { status } = run();

    expect(status).toBe(0);
    expect(ghCalls()).toContain(VERSION_CALL);
    expect(badgeOf(VERSION_GIST)).toEqual({
      schemaVersion: 1,
      label: 'version',
      message: 'v5.0.0',
      color: 'blue',
    });
  });

  it('reads the row the regression check writes when coverage improves', () => {
    const improved = { statements: 99, branches: 96, functions: 99, lines: 87.5 };
    writeRepoFile(
      'COVERAGE_METRICS.md',
      refreshMetricsContent(withLines('99.08'), improved, '2026-12-25')
    );

    run();

    expect(badgeOf(COVERAGE_GIST)).toMatchObject({ message: '87.50%', color: 'green' });
  });

  it('reads the Lines row of the COVERAGE_METRICS.md this repository commits', () => {
    writeRepoFile(
      'COVERAGE_METRICS.md',
      readFileSync(join(__dirname, '..', '..', 'COVERAGE_METRICS.md'), 'utf8')
    );

    run();

    expect(badgeOf(COVERAGE_GIST)).toMatchObject({
      message: expect.stringMatching(/^\d+\.?\d*%$/),
    });
  });

  it.each([
    ['90.00', 'brightgreen'],
    ['89.99', 'green'],
    ['80.00', 'green'],
    ['79.99', 'yellowgreen'],
    ['70.00', 'yellowgreen'],
    ['69.99', 'yellow'],
    ['60.00', 'yellow'],
    ['59.99', 'orange'],
    ['50.00', 'orange'],
    ['49.99', 'red'],
  ])('colours a Lines baseline of %s %s', (lines, color) => {
    writeRepoFile('COVERAGE_METRICS.md', withLines(lines));

    run();

    expect(badgeOf(COVERAGE_GIST)).toMatchObject({ message: `${lines}%`, color });
  });

  it('reads the row in any case and spacing, as the regression check does', () => {
    writeRepoFile('COVERAGE_METRICS.md', metricsFile(['|lines\t|\t97.10% |']));

    run();

    expect(badgeOf(COVERAGE_GIST)).toMatchObject({ message: '97.10%' });
  });

  // The history table has a Lines column too: its 91.14% is never the badge.
  it.each([
    [
      'has no Lines row in its summary',
      (): void => writeRepoFile('COVERAGE_METRICS.md', metricsFile([])),
    ],
    ['is missing', (): void => rmSync(join(workDir, 'COVERAGE_METRICS.md'))],
  ])('writes the version badge alone when COVERAGE_METRICS.md %s', (_case, arrange) => {
    arrange();

    const { status, output } = run();

    expect(status).toBe(0);
    expect(output).toContain('::warning::');
    expect(ghCalls()).toEqual([VERSION_CALL]);
  });

  it('writes no gist when a badge cannot be built', () => {
    stubCommand('jq', 'exit 1\n');

    const { status, output } = run();

    expect(status).toBe(0);
    expect(output).toContain('::warning::The coverage badge could not be built');
    expect(ghCalls()).toEqual([]);
  });

  it('writes no version badge, and still the coverage, when package.json has no version', () => {
    writeRepoFile('package.json', JSON.stringify({ name: 'fake' }));

    const { status, output } = run();

    expect(status).toBe(0);
    expect(output).toContain('::warning::');
    expect(ghCalls()).toEqual([COVERAGE_CALL]);
  });

  it('tries a gist three times, warns, and goes on to the other badge', () => {
    const { status, output } = run({ env: { FAIL_GISTS: COVERAGE_GIST } });

    expect(status).toBe(0);
    expect(output).toContain(`::warning::Badge gist ${COVERAGE_GIST} could not be updated`);
    expect(ghCalls()).toEqual([COVERAGE_CALL, COVERAGE_CALL, COVERAGE_CALL, VERSION_CALL]);
  });

  it('fails without calling gh when a gist id is missing', () => {
    const { status, output } = run({ args: [COVERAGE_GIST] });

    expect(status).toBe(1);
    expect(output).toContain('::error::');
    expect(ghCalls()).toEqual([]);
  });
});
