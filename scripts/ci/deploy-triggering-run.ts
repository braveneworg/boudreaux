/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { needsOf, splitJobs } from './workflow-jobs';

import type { JobText } from './workflow-jobs';

/**
 * What deploy.yml requires of the CI run that starts it, and where each job
 * of a workflow requires it: in an `if` of its own, or through a job it
 * needs.
 *
 * A job-level `if` may call a status function such as `always()`, which runs
 * the job after a job it needs was skipped. So a job with an `if` of its own
 * is judged on that `if` alone, whatever it needs.
 *
 * This reads the workflow's text, with no YAML parser, in the layout
 * deploy.yml has: a job's keys four spaces in, one plain `key:` to a line,
 * and after `if:` the conditions joined by `&&`, bare or inside one
 * `${{ }}`, on one line or folded over the lines below. It throws on what
 * it can tell is written another way: a line indented less than the job's
 * keys, a key that is quoted or written twice, a value whose quote or
 * bracket does not close on its line, and a term that is not one of the
 * conditions.
 */

export const STARTED_BY_A_PUSH = "github.event.workflow_run.event == 'push'";
export const FROM_THIS_REPOSITORY =
  'github.event.workflow_run.head_repository.full_name == github.repository';
export const PASSED = "github.event.workflow_run.conclusion == 'success'";
export const CONDITIONS: readonly string[] = [STARTED_BY_A_PUSH, FROM_THIS_REPOSITORY, PASSED];

export const IN_ITS_OWN_IF = 'in its own if';
export const THROUGH_NEEDS = 'through a job it needs';
export const lacks = (conditions: readonly string[]): string => `lacks ${conditions.join(' and ')}`;

const unreadable = (id: string, problem: string): Error =>
  new Error(`Workflow job "${id}" ${problem}`);

const IF_KEY = '\n    if:';

/** What a value must end with on its own line, by the character it opens with. */
const CLOSERS = new Map([
  ['"', '"'],
  ["'", "'"],
  ['[', ']'],
  ['{', '}'],
]);

/** The key of one line of a job's own map. Throws on a line it cannot read. */
const keyOf = (id: string, line: string): string => {
  const key = /^ {4}([a-z][a-z-]*):(?: |$)/.exec(line)?.[1];
  if (key === undefined) {
    throw unreadable(id, `has a line this reader cannot read: "${line.trim()}"`);
  }
  const value = line.slice(line.indexOf(':') + 1).trim();
  const closer = CLOSERS.get(value.charAt(0));
  if (closer !== undefined && (value.length === 1 || !value.endsWith(closer))) {
    throw unreadable(id, `has a value that does not close on its line: "${line.trim()}"`);
  }
  return key;
};

/** The keys of a job's own map: its lines four spaces in, comments aside. */
const ownKeys = ({ id, block }: JobText): string[] => {
  const lines = block.split('\n').slice(1);
  const shallow = lines.find((line) => /^ {0,3}[^ #]/.test(line));
  if (shallow !== undefined) {
    throw unreadable(id, `has a line indented less than its keys: "${shallow.trim()}"`);
  }
  const keys = lines.filter((line) => /^ {4}[^ #]/.test(line)).map((line) => keyOf(id, line));
  const twice = keys.find((key, index) => keys.indexOf(key) !== index);
  if (twice !== undefined) {
    throw unreadable(id, `has the key "${twice}" twice`);
  }
  return keys;
};

/**
 * The conditions a job's own `if` requires, or `undefined` for a job without
 * one. Throws on a term that is not one of the conditions.
 */
const ownConditions = (job: JobText): string[] | undefined => {
  if (!ownKeys(job).includes('if')) {
    return undefined;
  }
  const rest = job.block.slice(job.block.indexOf(IF_KEY) + IF_KEY.length);
  // The value runs on over blank lines and lines indented past the key.
  const end = rest.search(/\n(?! {5}| *\n| *$)/);
  const terms = (end === -1 ? rest : rest.slice(0, end))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\$\{\{ /, '')
    .replace(/ \}\}$/, '')
    .split(' && ');
  const unknown = terms.find((term) => !CONDITIONS.includes(term));
  if (unknown !== undefined) {
    throw unreadable(job.id, `has a condition this reader cannot read: "${unknown}"`);
  }
  return terms;
};

/** Where one job requires the conditions, or which of them it lacks. */
const requirementOf = (jobs: readonly JobText[], id: string): string => {
  const job = jobs.find((candidate) => candidate.id === id);
  if (!job) {
    throw new Error(`A job needs "${id}", which is no job of the workflow.`);
  }
  const own = ownConditions(job);
  if (own !== undefined) {
    const lacking = CONDITIONS.filter((condition) => !own.includes(condition));
    return lacking.length === 0 ? IN_ITS_OWN_IF : lacks(lacking);
  }
  const inherits = needsOf(job.id, job.block).some((needed) =>
    [IN_ITS_OWN_IF, THROUGH_NEEDS].includes(requirementOf(jobs, needed))
  );
  return inherits ? THROUGH_NEEDS : lacks(CONDITIONS);
};

/**
 * Every job of a workflow, in the order written, beside where it requires
 * the conditions: `IN_ITS_OWN_IF`, `THROUGH_NEEDS`, or `lacks(...)` with the
 * conditions it does not require. Throws on a job it cannot read.
 */
export const requirements = (workflow: string): [job: string, requirement: string][] => {
  const jobs = splitJobs(workflow);
  return jobs.map(({ id }) => [id, requirementOf(jobs, id)]);
};
