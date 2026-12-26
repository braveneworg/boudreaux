/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Reads the jobs of a GitHub Actions workflow from its text: which triggers
 * each job runs for, and the check names GitHub reports for it. The specs
 * that pin a workflow read it as text, with no YAML parser, so this reads
 * one way of writing each key and throws on any other. A job it read wrongly
 * would be a check a spec believes runs and GitHub skips.
 */

export type Trigger = 'pull_request' | 'push';

/** One job as the workflow writes it, with none of its keys read. */
export interface JobText {
  id: string;
  /** The job's text, from its key line to the next job's. */
  block: string;
}

export interface Job extends JobText {
  name: string;
  /** The triggers the job's own `if:` lets through. */
  triggers: readonly Trigger[];
  /** The ids in the job's `needs:`. */
  needs: readonly string[];
  /** Each matrix key with its values, in the order written. */
  matrix: readonly (readonly [string, readonly string[]])[];
}

const JOBS_KEY = '\njobs:\n';

/** The job conditions this reader knows, and the triggers each lets through. */
const TRIGGERS_OF = new Map<string, readonly Trigger[]>([
  ["github.event_name == 'pull_request'", ['pull_request']],
  ["github.event_name == 'push'", ['push']],
]);

const unreadable = (id: string, problem: string): Error =>
  new Error(`Workflow job "${id}" ${problem}`);

// Four spaces in: a line of the job's own map, never a step's.
const nameOf = (id: string, block: string): string => {
  const name = /^ {4}name: ([^\n]+)$/m.exec(block)?.[1];
  if (name === undefined) {
    throw unreadable(id, 'has no `name:` line. GitHub would report the check by its id.');
  }
  return name;
};

const triggersOf = (id: string, block: string): readonly Trigger[] => {
  const condition = /^ {4}if:([^\n]*)$/m.exec(block)?.[1].trim();
  if (condition === undefined) {
    return ['pull_request', 'push'];
  }
  const triggers = TRIGGERS_OF.get(condition);
  if (!triggers) {
    throw unreadable(
      id,
      `has a condition this reader cannot read: "${condition}". ` +
        'Teach TRIGGERS_OF which triggers it lets through.'
    );
  }
  return triggers;
};

/** The ids in a job's `needs: [a, b]`, or none. Throws on any other way of writing it. */
export const needsOf = (id: string, block: string): string[] => {
  const written = /^ {4}needs:([^\n]*)$/m.exec(block)?.[1];
  if (written === undefined) {
    return [];
  }
  const list = /^ \[([^\]]*)\]$/.exec(written)?.[1];
  if (list === undefined) {
    throw unreadable(
      id,
      'writes `needs` in a form this reader cannot read. Write `needs: [a, b]`.'
    );
  }
  return list
    .split(',')
    .map((needed) => needed.trim())
    .filter(Boolean);
};

const matrixOf = (id: string, block: string): Job['matrix'] => {
  const key = '\n      matrix:\n';
  const start = block.indexOf(key);
  if (start === -1) {
    return [];
  }
  const lines = block.slice(start + key.length).split('\n');
  const end = lines.findIndex((line) => !line.startsWith('        '));
  return lines.slice(0, end === -1 ? undefined : end).map((line) => {
    const entry = /^ {8}([\w-]+): \[([^\]]*)\]$/.exec(line);
    if (!entry) {
      throw unreadable(
        id,
        `has a matrix line this reader cannot read: "${line.trim()}". Write \`key: [a, b]\`.`
      );
    }
    return [entry[1], entry[2].split(',').map((value) => value.trim())];
  });
};

/**
 * Every job under the workflow's `jobs:` as its id and its text, in the
 * order written. It reads no key of a job, so it splits a workflow whose
 * conditions `readJobs` does not know. Throws on a workflow with no `jobs:`
 * map, and on a job key it cannot read.
 */
export const splitJobs = (workflow: string): JobText[] => {
  const start = workflow.indexOf(JOBS_KEY);
  if (start === -1) {
    throw new Error('The workflow has no `jobs:` map.');
  }
  const lines = workflow.slice(start + JOBS_KEY.length).split('\n');
  // Two spaces in and not a comment: the line that opens a job.
  const opens = lines.flatMap((line, at) => (/^ {2}[^ #]/.test(line) ? [at] : []));
  return opens.map((at, index) => {
    const line = lines.at(at) ?? '';
    const id = /^ {2}([A-Za-z_][\w-]*):$/.exec(line)?.[1];
    if (id === undefined) {
      throw new Error(`The workflow opens a job with a line this reader cannot read: "${line}"`);
    }
    return { id, block: lines.slice(at, opens.at(index + 1)).join('\n') };
  });
};

/** Every job under the workflow's `jobs:`, in the order written. */
export const readJobs = (workflow: string): Job[] =>
  splitJobs(workflow).map(({ id, block }) => ({
    id,
    block,
    name: nameOf(id, block),
    triggers: triggersOf(id, block),
    needs: needsOf(id, block),
    matrix: matrixOf(id, block),
  }));

/**
 * The jobs a trigger runs: those whose own condition lets it through and
 * whose needed jobs all run too. GitHub skips a job that needs a skipped one.
 */
export const jobsFor = (jobs: readonly Job[], trigger: Trigger): Job[] => {
  const runs = (job: Job): boolean =>
    job.triggers.includes(trigger) &&
    job.needs.every((id) => {
      const needed = jobs.find((candidate) => candidate.id === id);
      if (!needed) {
        throw unreadable(job.id, `needs "${id}", which is no job of the workflow.`);
      }
      return runs(needed);
    });
  return jobs.filter(runs);
};

/** The names GitHub reports for one job: its `name`, once for each matrix value. */
export const checkNames = (job: Job): string[] => {
  const names = job.matrix.reduce(
    (expanded, [key, values]) =>
      expanded.flatMap((name) =>
        values.map((value) => name.replaceAll(`\${{ matrix.${key} }}`, value))
      ),
    [job.name]
  );
  if (names.some((name) => name.includes('${{'))) {
    throw unreadable(job.id, `has a name this reader cannot fill in: "${job.name}".`);
  }
  return names;
};
