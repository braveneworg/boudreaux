/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How a workflow names its concurrency group, and what it writes for
 * `cancel-in-progress`.
 *
 * This reads the workflow's text, with no YAML parser, in the layout
 * deploy.yml has: under the workflow's own `concurrency:`, the keys `group`
 * and `cancel-in-progress` two spaces in, one plain `key:` to a line. The
 * group is a name that ends in one `${{ }}`, on one line or folded over the
 * lines below, and the expression is terms joined by `&&`, then at most one
 * `||` and one term after it. GitHub gives such an expression the value of
 * the last `&&` term when every term before it holds and that value is not
 * one GitHub counts as false, such as an empty string. Otherwise it gives
 * the value of the term after `||`, where the expression has one. It throws
 * on what it can tell is written another way.
 */

export interface ConcurrencyGroup {
  /** The name up to its expression. */
  prefix: string;
  /** The terms joined by `&&` before the last one: what a run must meet. */
  conditions: readonly string[];
  /** The last of those terms: what the group is named for when a run meets them. */
  whenMet: string;
  /** The term after `||`: what the group is named for otherwise. */
  otherwise: string | undefined;
}

export interface Concurrency {
  group: ConcurrencyGroup;
  /** What the workflow writes after `cancel-in-progress:`. */
  cancelInProgress: string | undefined;
}

const CONCURRENCY_KEY = '\nconcurrency:\n';
const GROUP = 'group';
const CANCEL_IN_PROGRESS = 'cancel-in-progress';
const KNOWN_KEYS = [GROUP, CANCEL_IN_PROGRESS];

const unreadable = (problem: string): Error => new Error(`Workflow concurrency ${problem}`);

/**
 * The lines of the workflow's own `concurrency:` map, blank ones aside. A
 * comment at the margin below the map's last line is not one of them.
 */
const ownLines = (workflow: string): string[] => {
  const start = workflow.indexOf(CONCURRENCY_KEY);
  if (start === -1) {
    throw new Error('The workflow has no `concurrency:` map.');
  }
  const lines = workflow.slice(start + CONCURRENCY_KEY.length).split('\n');
  // A line at the margin that is no comment opens the workflow's next key.
  const end = lines.findIndex((line) => /^[^\s#]/.test(line));
  const upToNextKey = lines
    .slice(0, end === -1 ? undefined : end)
    .filter((line) => line.trim() !== '');
  const last = upToNextKey.findLastIndex((line) => !line.startsWith('#'));
  return upToNextKey.slice(0, last + 1);
};

/**
 * Each key of the map beside its value, in the order written. A value that
 * runs on over the lines below, indented past the keys, is joined by spaces.
 */
const entriesOf = (lines: readonly string[]): [key: string, value: string][] =>
  lines.reduce<[string, string][]>((entries, line) => {
    const key = /^ {2}([a-z][a-z-]*):(?: |$)/.exec(line)?.[1];
    if (key !== undefined) {
      return [...entries, [key, line.slice(line.indexOf(':') + 1).trim()]];
    }
    const last = entries.at(-1);
    if (last === undefined || !line.startsWith('   ')) {
      throw unreadable(`has a line this reader cannot read: "${line.trim()}"`);
    }
    const [lastKey, written] = last;
    const runsOn = `${written} ${line.trim()}`.trim();
    return [...entries.slice(0, -1), [lastKey, runsOn]];
  }, []);

/** The parts of a group's name. Throws on a name it cannot read. */
const groupOf = (written: string): ConcurrencyGroup => {
  const cannotRead = unreadable(`names its group in a form this reader cannot read: "${written}"`);
  const nameAndExpression = /^([\w-]*)\$\{\{ (.+) \}\}$/.exec(written);
  if (nameAndExpression === null) {
    throw cannotRead;
  }
  const [, prefix, expression] = nameAndExpression;
  // Brackets regroup the terms, and a second expression is a second name.
  if (/[()]|\$\{\{|\}\}/.test(expression)) {
    throw cannotRead;
  }
  const [chain, ...fallbacks] = expression.split(' || ');
  const terms = chain.split(' && ');
  // An operator left in a term stood without spaces, and a quote left open
  // was split at an operator inside a string.
  const misread = [...terms, ...fallbacks].some(
    (term) => /&&|\|\|/.test(term) || term.split("'").length % 2 === 0
  );
  if (fallbacks.length > 1 || misread) {
    throw cannotRead;
  }
  return {
    prefix,
    conditions: terms.slice(0, -1),
    whenMet: terms.at(-1) ?? '',
    otherwise: fallbacks.at(0),
  };
};

/**
 * The concurrency of a workflow: the parts of its group's name, and what it
 * writes for `cancel-in-progress`, if anything. Throws on a workflow with no
 * `concurrency:` map of its own, on a map without a group, and on a map or a
 * group it cannot read.
 */
export const concurrencyOf = (workflow: string): Concurrency => {
  const entries = entriesOf(ownLines(workflow));
  const keys = entries.map(([key]) => key);
  const unknown = keys.find((key) => !KNOWN_KEYS.includes(key));
  if (unknown !== undefined) {
    throw unreadable(`has the key "${unknown}", which this reader does not know`);
  }
  const twice = keys.find((key, index) => keys.indexOf(key) !== index);
  if (twice !== undefined) {
    throw unreadable(`has the key "${twice}" twice`);
  }
  const values = new Map(entries);
  const group = values.get(GROUP);
  if (group === undefined) {
    throw unreadable('names no group');
  }
  return { group: groupOf(group), cancelInProgress: values.get(CANCEL_IN_PROGRESS) };
};
