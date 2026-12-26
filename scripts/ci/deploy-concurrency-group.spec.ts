/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

import { concurrencyOf } from './deploy-concurrency-group';
import { CONDITIONS, PASSED, STARTED_BY_A_PUSH } from './deploy-triggering-run';

/**
 * A run of deploy.yml starts its jobs only when the CI run that started it
 * meets the three conditions deploy-triggering-run.spec.ts pins on the jobs.
 * Such a run is in the concurrency group named for the branch, where a newer
 * run cancels the one in progress. A run that starts no job has a
 * concurrency group of its own, so it cancels no deploy in progress. For
 * that the group names the same three conditions. The first `describe` pins
 * the group. The second proves the reading of a workflow that the first
 * relies on, on a sample workflow.
 */

const deploy = readFileSync(
  join(__dirname, '..', '..', '.github', 'workflows', 'deploy.yml'),
  'utf8'
);

/** A GitHub expression, written where no template literal reads its `${`. */
const expression = (text: string): string => `\${{ ${text} }}`;

describe('deploy.yml — a run that starts no job has a concurrency group of its own', () => {
  it('names the group for the branch when the CI run meets what every job requires, and for the run’s own id otherwise', () => {
    expect(concurrencyOf(deploy).group).toEqual({
      prefix: 'cicd-',
      conditions: CONDITIONS,
      whenMet: 'github.ref_name',
      otherwise: 'github.run_id',
    });
  });

  it('cancels the run in progress in its group', () => {
    expect(concurrencyOf(deploy).cancelInProgress).toBe('true');
  });
});

describe('concurrencyOf', () => {
  /** A workflow whose `concurrency:` map holds the lines given. */
  const sample = (lines: string[]): string =>
    [
      'name: Sample',
      '',
      'on:',
      '  push:',
      '',
      '# A comment above the map.',
      'concurrency:',
      ...lines,
      '',
      '# A comment above the next key, which is not a line of the map.',
      'jobs:',
      '  only:',
      '    runs-on: ubuntu-latest',
      // A job's group, which is not the workflow's.
      '    concurrency:',
      '      group: a-job',
      '',
    ].join('\n');

  const terms = [...CONDITIONS, 'github.ref_name'];
  const CANCELS = '  cancel-in-progress: true';
  const OWN_GROUP = `  group: ${expression('github.run_id')}`;
  /** What the two cases below read, from one group written two ways. */
  const SAMPLE_GROUP = {
    prefix: 'sample-',
    conditions: CONDITIONS,
    whenMet: 'github.ref_name',
    otherwise: 'github.run_id',
  };

  it('reads a group written on one line', () => {
    const group = `  group: sample-${expression(`${terms.join(' && ')} || github.run_id`)}`;

    expect(concurrencyOf(sample([group, CANCELS]))).toEqual({
      group: SAMPLE_GROUP,
      cancelInProgress: 'true',
    });
  });

  it('reads a group folded over the lines below', () => {
    const folded = `  group: sample-${expression(`${terms.join(' &&\n    ')} ||\n    github.run_id`)}`;

    expect(concurrencyOf(sample([CANCELS, ...folded.split('\n')])).group).toEqual(SAMPLE_GROUP);
  });

  it('reads a group of one term as naming no condition, and nothing otherwise', () => {
    const group = `  group: ${expression('github.ref_name')}`;

    expect(concurrencyOf(sample([group, CANCELS])).group).toEqual({
      prefix: '',
      conditions: [],
      whenMet: 'github.ref_name',
      otherwise: undefined,
    });
  });

  it('reads the conditions a group names, in the order written', () => {
    const group = `  group: ${expression(`${PASSED} && ${STARTED_BY_A_PUSH} && 'main' || 'idle'`)}`;

    expect(concurrencyOf(sample([group, CANCELS])).group).toEqual({
      prefix: '',
      conditions: [PASSED, STARTED_BY_A_PUSH],
      whenMet: "'main'",
      otherwise: "'idle'",
    });
  });

  it('reads a map without cancel-in-progress as writing none', () => {
    const { group, cancelInProgress } = concurrencyOf(sample([OWN_GROUP]));

    expect(group.whenMet).toBe('github.run_id');
    expect(cancelInProgress).toBeUndefined();
  });

  it('throws on a workflow whose concurrency is not a map of its own', () => {
    const workflow = sample([OWN_GROUP]).replace('\nconcurrency:\n', '\nconcurrency: sample\n');

    expect(() => concurrencyOf(workflow)).toThrow('The workflow has no `concurrency:` map.');
  });

  it.each([
    ['a map with no group', [CANCELS], 'names no group'],
    [
      'a key it does not know',
      [OWN_GROUP, '  queue: max'],
      'has the key "queue", which this reader does not know',
    ],
    [
      'a key written twice',
      [CANCELS, OWN_GROUP, '  cancel-in-progress: false'],
      'has the key "cancel-in-progress" twice',
    ],
    [
      'a comment among the keys',
      [OWN_GROUP, '  # A comment.', CANCELS],
      'has a line this reader cannot read: "# A comment."',
    ],
    [
      'a comment at the margin among the keys',
      [OWN_GROUP, '# At the margin.', CANCELS],
      'has a line this reader cannot read: "# At the margin."',
    ],
    [
      'a quoted key',
      ['  "group": sample', CANCELS],
      'has a line this reader cannot read: ""group": sample"',
    ],
    [
      'a line indented less than the keys',
      [CANCELS, ' group: sample'],
      'has a line this reader cannot read: "group: sample"',
    ],
    [
      'a first line indented past the keys',
      ['    group: sample', CANCELS],
      'has a line this reader cannot read: "group: sample"',
    ],
    [
      'a group in a block scalar',
      ['  group: >-', `    ${expression('github.run_id')}`],
      `names its group in a form this reader cannot read: ">- ${expression('github.run_id')}"`,
    ],
  ])('throws on %s', (_case, lines, message) => {
    expect(() => concurrencyOf(sample(lines))).toThrow(`Workflow concurrency ${message}`);
  });

  it.each([
    ['that is no expression', 'sample-main'],
    ['of two expressions', `${expression('github.workflow')}-${expression('github.run_id')}`],
    ['with text after its expression', `${expression('github.run_id')}-sample`],
    ['with terms in brackets', expression(`${PASSED} && ('main' || github.run_id)`)],
    ['with a second ||', expression(`${PASSED} && 'main' || github.head_ref || github.run_id`)],
    ['with a condition after its ||', expression(`github.head_ref || ${PASSED} && 'main'`)],
    ['whose operators stand without spaces', expression(`${PASSED}&&'main'||github.run_id`)],
    [
      'with an operator inside a quoted term',
      expression(`github.ref_name == 'a && b' && 'main' || github.run_id`),
    ],
  ])('throws on a group %s', (_case, written) => {
    expect(() => concurrencyOf(sample([`  group: ${written}`, CANCELS]))).toThrow(
      `Workflow concurrency names its group in a form this reader cannot read: "${written}"`
    );
  });
});
