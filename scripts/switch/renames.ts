/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readDocuments } from './count-reads';
import { planRenames, type RenameDirection, type RenameStep } from './rename-plan';
import { COLLECTION_PAIRS } from './switch-names';

import type { Db } from 'mongodb';

export interface RenameRun {
  lines: string[];
  /** True when the run was refused: the caller exits 1. */
  failed: boolean;
}

const MOVES: ReadonlySet<RenameStep['kind']> = new Set(['rename', 'drop empty, then rename']);

const describeStep = ({ kind, from, to, documents }: RenameStep): string =>
  kind === 'rename'
    ? `${from} → ${to}: ${documents} documents`
    : `${from} → ${to}: ${documents} documents, after dropping the empty ${to}`;

/**
 * Rename every kept model's collection from its old name to its new one
 * (`forward`, the switch) or back (`back`, the way back). MongoDB's rename
 * keeps the documents and the indexes. A dry run changes nothing. Renames are
 * not transactional: a run that stops half-way is finished by running again.
 */
export const runRenames = async (
  db: Db,
  direction: RenameDirection,
  apply: boolean
): Promise<RenameRun> => {
  const verb = direction === 'forward' ? 'rename' : 'rename back';
  const { steps, refusals } = planRenames(COLLECTION_PAIRS, await readDocuments(db), direction);
  if (refusals.length > 0) {
    return {
      lines: ['Refused, nothing renamed:', ...refusals.map((refusal) => `  ${refusal}`)],
      failed: true,
    };
  }

  const moves = steps.filter(({ kind }) => MOVES.has(kind));
  const done = steps.filter(({ kind }) => kind === 'done').length;
  if (moves.length === 0) {
    return { lines: [`Nothing left to ${verb}: ${done} already done.`], failed: false };
  }

  const lines = [
    `To ${verb} (${done} already done):`,
    ...moves.map((step) => `  ${describeStep(step)}`),
  ];
  if (!apply) {
    return {
      lines: [
        ...lines,
        `Dry run: nothing changed. Run again with --apply to ${verb} ${moves.length} collections.`,
      ],
      failed: false,
    };
  }
  for (const { kind, from, to } of moves) {
    if (kind === 'drop empty, then rename') await db.collection(to).drop();
    await db.renameCollection(from, to);
  }
  const renamed = direction === 'forward' ? 'Renamed' : 'Renamed back';
  return { lines: [...lines, `${renamed} ${moves.length} collections.`], failed: false };
};
