/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CleanupPlan } from './cleanup-plan';
import type { RemovedEntry } from './removed-file';

const tally = (labels: readonly string[]): string[] => {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => `  ${label}: ${count}`);
};

const headed = (heading: string, labels: readonly string[]): string[] => [
  `${heading}: ${labels.length}`,
  ...tally(labels),
];

/**
 * A clean-up's entries as lines of counts, per collection (and field), never
 * a stored value: what a dry run would change, what a run changed, or what a
 * removed file holds. Rows of dropped collections are counted with them.
 */
export const summarizeCleanup = (
  entries: readonly RemovedEntry[],
  keptRetired: CleanupPlan['keptRetired']
): string[] => {
  const dropped = new Set(
    entries.flatMap((entry) => (entry.kind === 'dropped' ? [entry.collection] : []))
  );
  const rowsOf = (inDropped: boolean): string[] =>
    entries.flatMap((entry) =>
      entry.kind === 'row' && dropped.has(entry.collection) === inDropped ? [entry.collection] : []
    );
  const fieldsOf = (kind: 'link' | 'field'): string[] =>
    entries.flatMap((entry) => (entry.kind === kind ? [`${entry.collection}.${entry.field}`] : []));
  const droppedRows = rowsOf(true);
  return [
    ...headed('Rows', rowsOf(false)),
    ...headed('Links set to null', fieldsOf('link')),
    ...headed('Fields unset', fieldsOf('field')),
    `Retired collections dropped: ${dropped.size}`,
    ...[...dropped].map(
      (collection) =>
        `  ${collection}: ${droppedRows.filter((name) => name === collection).length} documents`
    ),
    `Orphaned purchases kept: ${entries.filter(({ kind }) => kind === 'kept').length}`,
    ...(keptRetired.length > 0
      ? [
          'Retired collections kept, rows still link to them:',
          ...keptRetired.map(({ collection, links }) => `  ${collection}: ${links} rows`),
        ]
      : []),
  ];
};
