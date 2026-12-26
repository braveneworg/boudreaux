/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { checkNames, jobsFor, needsOf, readJobs, splitJobs } from './workflow-jobs';

/** One job as a workflow writes it: its key, then its own lines four spaces in. */
const job = (id: string, ...lines: string[]): string =>
  [`  ${id}:`, ...lines.map((line) => `    ${line}`), '    runs-on: ubuntu-latest', ''].join('\n');

const workflow = (...jobs: string[]): string =>
  ['name: Fake', '', 'on:', '  push:', '    branches: [main]', '', 'jobs:', ...jobs].join('\n');

const PR_ONLY = "if: github.event_name == 'pull_request'";
const PUSH_ONLY = "if: github.event_name == 'push'";

const idsFor = (text: string, trigger: 'pull_request' | 'push'): string[] =>
  jobsFor(readJobs(text), trigger).map(({ id }) => id);

describe('splitJobs', () => {
  it('reads the id and the text of each job, and none of its keys', () => {
    const jobs = splitJobs(
      workflow(
        job('first', "if: github.ref == 'refs/heads/main'"),
        '  # ── A comment between jobs ──',
        job('Second', 'needs: first')
      )
    );

    expect(jobs.map(({ id }) => id)).toEqual(['first', 'Second']);
    expect(jobs.at(0)?.block).toContain("if: github.ref == 'refs/heads/main'");
    expect(jobs.at(0)?.block).not.toContain('needs: first');
    expect(jobs.at(1)?.block).toContain('needs: first');
  });
});

describe('needsOf', () => {
  it('reads the ids a job needs from its text', () => {
    expect(needsOf('test', job('test', 'needs: [lint, build ]'))).toEqual(['lint', 'build']);
  });

  it('reads none for a job with no needs', () => {
    expect(needsOf('lint', job('lint', 'name: Lint'))).toEqual([]);
  });
});

describe('readJobs', () => {
  it('reads each job with its id, its name and its own text', () => {
    const jobs = readJobs(
      workflow(
        job('lint', 'name: Lint & Type Check'),
        '  # ── A comment between jobs ──',
        job('E2E_tests', 'name: E2E')
      )
    );

    expect(jobs.map(({ id, name }) => [id, name])).toEqual([
      ['lint', 'Lint & Type Check'],
      ['E2E_tests', 'E2E'],
    ]);
    expect(jobs.at(0)?.block).toContain('name: Lint & Type Check');
    expect(jobs.at(0)?.block).not.toContain('name: E2E');
  });

  it("reads a job's own name and condition, never a step's", () => {
    const [build] = readJobs(
      workflow(
        job(
          'build',
          'name: Build',
          'steps:',
          '  - name: Upload',
          "    if: github.event_name == 'pull_request'"
        )
      )
    );

    expect(build.name).toBe('Build');
    expect(build.triggers).toEqual(['pull_request', 'push']);
  });

  it('reads the ids a job needs', () => {
    const [, test] = readJobs(
      workflow(job('lint', 'name: Lint'), job('test', 'name: Test', 'needs: [lint, build ]'))
    );

    expect(test.needs).toEqual(['lint', 'build']);
  });

  it.each([
    ['a workflow with no jobs map', 'name: Fake\n', 'no `jobs:` map'],
    ['a job key with a comment after it', workflow('  build: # the build\n'), 'opens a job'],
    ['a job with no name', workflow(job('build')), 'has no `name:` line'],
    [
      'a condition it does not know',
      workflow(job('build', 'name: Build', "if: github.ref == 'refs/heads/main'")),
      'Teach TRIGGERS_OF',
    ],
    [
      'a condition on the next line',
      workflow(job('build', 'name: Build', 'if: >-')),
      'TRIGGERS_OF',
    ],
    ['a scalar needs', workflow(job('build', 'name: Build', 'needs: lint')), 'needs: [a, b]'],
    [
      'a needs list on the lines below',
      workflow(job('build', 'name: Build', 'needs:', '  - lint')),
      'needs: [a, b]',
    ],
    [
      'a matrix that excludes a value',
      workflow(
        job(
          'test',
          'name: Test ${{ matrix.shard }}',
          'strategy:',
          '  matrix:',
          '    shard: [1, 2]',
          '    exclude:',
          '      - shard: 2'
        )
      ),
      'matrix line',
    ],
  ])('throws on %s', (_case, text, message) => {
    expect(() => readJobs(text)).toThrow(message);
  });
});

describe('jobsFor', () => {
  const text = workflow(
    job('lint', 'name: Lint', PR_ONLY),
    job('test', 'name: Test', 'needs: [lint]'),
    job('report', 'name: Report', 'needs: [test]'),
    job('build', 'name: Build'),
    job('badges', 'name: Badges', PUSH_ONLY)
  );

  it('runs a job with no condition for both triggers', () => {
    expect(idsFor(text, 'pull_request')).toContain('build');
    expect(idsFor(text, 'push')).toContain('build');
  });

  it('runs a job for the trigger its condition names, and not for the other', () => {
    expect(idsFor(text, 'pull_request')).toEqual(['lint', 'test', 'report', 'build']);
  });

  it('skips a job that needs a skipped job, and the jobs that need it in turn', () => {
    expect(idsFor(text, 'push')).toEqual(['build', 'badges']);
  });

  it('throws on a job that needs an id the workflow does not have', () => {
    const jobs = readJobs(workflow(job('test', 'name: Test', 'needs: [lint]')));

    expect(() => jobsFor(jobs, 'push')).toThrow('needs "lint"');
  });
});

describe('checkNames', () => {
  const matrixJob = (name: string, ...matrixLines: string[]): string =>
    workflow(job('test', `name: ${name}`, 'strategy:', '  fail-fast: false', ...matrixLines));

  it('reports the name of a job with no matrix as it is written', () => {
    const [build] = readJobs(workflow(job('build', 'name: Build Next.js app')));

    expect(checkNames(build)).toEqual(['Build Next.js app']);
  });

  it('reports one name for each matrix value', () => {
    const [test] = readJobs(
      matrixJob('Unit Tests (Shard ${{ matrix.shard }}/2)', '  matrix:', '    shard: [1, 2]')
    );

    expect(checkNames(test)).toEqual(['Unit Tests (Shard 1/2)', 'Unit Tests (Shard 2/2)']);
  });

  it('reports one name for each pairing of two matrix keys', () => {
    const [test] = readJobs(
      matrixJob(
        '${{ matrix.os }} node ${{ matrix.node }}',
        '  matrix:',
        '    os: [linux, mac]',
        '    node: [22, 24]'
      )
    );

    expect(checkNames(test)).toEqual([
      'linux node 22',
      'linux node 24',
      'mac node 22',
      'mac node 24',
    ]);
  });

  it('throws on a name it cannot fill in from the matrix', () => {
    const [test] = readJobs(
      matrixJob('Unit Tests ${{ matrix.shard }}', '  matrix: { shard: [1] }')
    );

    expect(() => checkNames(test)).toThrow('cannot fill in');
  });
});
