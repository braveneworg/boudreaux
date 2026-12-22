/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CollectionPair } from './switch-names';

/** `forward` renames old names to new ones (`rename`); `back` undoes it (`reverse`). */
export type RenameDirection = 'forward' | 'back';

/** What a run does with one collection. */
export interface RenameStep {
  kind: 'rename' | 'drop empty, then rename' | 'done' | 'absent';
  from: string;
  to: string;
  /** The documents that move, or that are already under `to`. */
  documents: number;
}

export interface RenamePlan {
  steps: RenameStep[];
  /** Why the run must stop before it renames anything; empty when it may go on. */
  refusals: string[];
}

const stepOf = (
  from: string,
  to: string,
  documents: ReadonlyMap<string, number>
): RenameStep | string => {
  const moving = documents.get(from);
  const waiting = documents.get(to);
  if (moving === undefined) {
    return { kind: waiting === undefined ? 'absent' : 'done', from, to, documents: waiting ?? 0 };
  }
  if (waiting === undefined) return { kind: 'rename', from, to, documents: moving };
  if (waiting === 0) return { kind: 'drop empty, then rename', from, to, documents: moving };
  return moving > 0
    ? `${from} → ${to}: both names hold documents (${moving} and ${waiting})`
    : `${from} → ${to}: both names exist and ${to} holds ${waiting} documents`;
};

/**
 * What renaming each collection would do, decided from the names that exist
 * and their documents alone, so a dry run and a real one agree. A run that
 * stopped half-way is finished by planning again: what it renamed is `done`.
 * Nothing is renamed while any collection is refused, because writing under
 * both names would leave one of them out of the other version's sight.
 *
 * @param documents - each existing collection's name and document count
 */
export const planRenames = (
  pairs: readonly CollectionPair[],
  documents: ReadonlyMap<string, number>,
  direction: RenameDirection
): RenamePlan => {
  const decided = pairs.map(({ oldName, newName }) =>
    direction === 'forward'
      ? stepOf(oldName, newName, documents)
      : stepOf(newName, oldName, documents)
  );
  return {
    steps: decided.filter((step): step is RenameStep => typeof step !== 'string'),
    refusals: decided.filter((step): step is string => typeof step === 'string'),
  };
};
