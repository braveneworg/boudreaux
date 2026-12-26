/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

import {
  CONDITIONS,
  FROM_THIS_REPOSITORY,
  IN_ITS_OWN_IF,
  PASSED,
  STARTED_BY_A_PUSH,
  THROUGH_NEEDS,
  lacks,
  requirements,
} from './deploy-triggering-run';

/**
 * deploy.yml deploys only for a CI run that a push to this repository's
 * `main` started and that passed. The trigger's branch filter names `main`;
 * the push, the repository and the conclusion are conditions of a job's
 * `if`. The first `describe` pins the trigger, and where every job requires
 * the three conditions. The second proves the reading of a workflow that
 * the first relies on, on a sample workflow.
 */

const deploy = readFileSync(
  join(__dirname, '..', '..', '.github', 'workflows', 'deploy.yml'),
  'utf8'
);

describe('deploy.yml — deploys only for a CI run started by a push to this repository’s main', () => {
  it('has one trigger: a completed CI run on main', () => {
    // From `on:` to the next key of the workflow, blank lines included.
    const fromOn = deploy.slice(deploy.indexOf('\non:\n') + 1);
    const trigger = fromOn.slice(0, fromOn.search(/\n+(?=\S)/));

    expect(trigger).toBe(
      [
        'on:',
        '  workflow_run:',
        '    workflows: ["CI"]',
        '    types:',
        '      - completed',
        '    branches: [main]',
      ].join('\n')
    );
  });

  it('requires the push, this repository and the passed run of every job', () => {
    expect(requirements(deploy)).toEqual([
      ['build-images', IN_ITS_OWN_IF],
      ['build-nginx', IN_ITS_OWN_IF],
      ['sync-to-s3', IN_ITS_OWN_IF],
      ['schema-push', THROUGH_NEEDS],
      ['deploy', THROUGH_NEEDS],
      ['version-bump', THROUGH_NEEDS],
    ]);
  });
});

describe('requirements', () => {
  /** The lines of an `if` that requires the conditions given, folded one to a line. */
  const foldedIf = (conditions: readonly string[]): string[] =>
    `    if: ${conditions.join(' &&\n      ')}`.split('\n');

  /** A workflow of three jobs in a chain, the first two with the `if` lines given. */
  const sample = (firstIf: string[], secondIf: string[] = []): string =>
    [
      'name: Sample',
      '',
      'jobs:',
      '  first:',
      '    runs-on: ubuntu-latest',
      ...firstIf,
      '    steps:',
      '      - run: echo first',
      '',
      '  # A comment between two jobs.',
      '  second:',
      '    # A comment among the keys of a job.',
      '    needs: [first]',
      ...secondIf,
      '    steps:',
      // A step's `if`, which is not the job's.
      '      - if: always()',
      '        run: echo second',
      '',
      '  third:',
      '    needs: [second]',
      '    steps:',
      '      - run: echo third',
      '',
    ].join('\n');

  it('finds the conditions in an if folded over three lines, and in the jobs that need it', () => {
    expect(requirements(sample(foldedIf(CONDITIONS)))).toEqual([
      ['first', IN_ITS_OWN_IF],
      ['second', THROUGH_NEEDS],
      ['third', THROUGH_NEEDS],
    ]);
  });

  it('finds them in an if written on one line inside an expression', () => {
    const oneLine = `    if: \${{ ${CONDITIONS.join(' && ')} }}`;

    expect(requirements(sample([oneLine]))).toEqual([
      ['first', IN_ITS_OWN_IF],
      ['second', THROUGH_NEEDS],
      ['third', THROUGH_NEEDS],
    ]);
  });

  it.each(CONDITIONS)('names the first job, and every job after it, without %s', (condition) => {
    const others = CONDITIONS.filter((other) => other !== condition);

    expect(requirements(sample(foldedIf(others)))).toEqual([
      ['first', lacks([condition])],
      ['second', lacks(CONDITIONS)],
      ['third', lacks(CONDITIONS)],
    ]);
  });

  it('judges a job with an if of its own on that if, whatever it needs', () => {
    expect(requirements(sample(foldedIf(CONDITIONS), foldedIf([PASSED])))).toEqual([
      ['first', IN_ITS_OWN_IF],
      ['second', lacks([STARTED_BY_A_PUSH, FROM_THIS_REPOSITORY])],
      ['third', lacks(CONDITIONS)],
    ]);
  });

  it('names a job that has no if and needs no job', () => {
    expect(requirements(sample([]))).toEqual([
      ['first', lacks(CONDITIONS)],
      ['second', lacks(CONDITIONS)],
      ['third', lacks(CONDITIONS)],
    ]);
  });

  it('throws on a job that needs an id the workflow does not have', () => {
    const workflow = sample(foldedIf(CONDITIONS)).replace('needs: [second]', 'needs: [fourth]');

    expect(() => requirements(workflow)).toThrow(
      'A job needs "fourth", which is no job of the workflow.'
    );
  });

  it.each([
    [
      'a term that is not one of the three',
      [...foldedIf([STARTED_BY_A_PUSH, FROM_THIS_REPOSITORY]), `      && (${PASSED} || always())`],
      `has a condition this reader cannot read: "(${PASSED} || always())"`,
    ],
    [
      'such a term on a line one space in, after a blank line',
      [...foldedIf(CONDITIONS), '', '     || always()'],
      `has a condition this reader cannot read: "${PASSED} || always()"`,
    ],
    [
      'such a term on the line below the if key',
      ['    if:', '      always()'],
      'has a condition this reader cannot read: "always()"',
    ],
    [
      'a quoted if key',
      ['    "if": always()'],
      'has a line this reader cannot read: ""if": always()"',
    ],
    ['a second if key', [...foldedIf(CONDITIONS), '    if: always()'], 'has the key "if" twice'],
    [
      'a line indented less than the job’s keys',
      ['   if: always()'],
      'has a line indented less than its keys: "if: always()"',
    ],
    [
      'a value whose quote does not close on its line',
      ['    name: "Second', ...foldedIf(CONDITIONS), '    env: "'],
      'has a value that does not close on its line: "name: "Second"',
    ],
    [
      'a value that is one quote, closed on a later line',
      ['    env: "', ...foldedIf(CONDITIONS), '    shell: bash"'],
      'has a value that does not close on its line: "env: ""',
    ],
    [
      'a value whose bracket does not close on its line',
      ['    env: { ONE: 1,', ...foldedIf(CONDITIONS), '    }'],
      'has a value that does not close on its line: "env: { ONE: 1,"',
    ],
  ])('throws on %s', (_case, secondIf, message) => {
    expect(() => requirements(sample(foldedIf(CONDITIONS), secondIf))).toThrow(
      `Workflow job "second" ${message}`
    );
  });
});
