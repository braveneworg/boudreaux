/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import type { RemovedEntry } from './removed-file';

const documents = z.number().int().nonnegative().nullable();

/** The part of a saved `count` report (`switch:count --save`) that `verify` compares against. */
export const countsBeforeSchema = z.object({
  collections: z.array(
    z.object({ oldName: z.string(), newName: z.string(), old: documents, new: documents })
  ),
  countedOnly: z.array(z.object({ name: z.string(), documents })),
});

export type CountsBefore = z.infer<typeof countsBeforeSchema>;

/**
 * Each difference between the database now and what it should hold: every
 * model's new name holds what it held before (under either name), less the
 * rows the clean-up removed from it; the collections left alone hold what
 * they held. Empty when the switch kept every document it meant to.
 *
 * @param now - each existing collection's name and document count
 */
export const compareCounts = (
  before: CountsBefore,
  removed: readonly RemovedEntry[],
  now: ReadonlyMap<string, number>
): string[] => {
  const removedFrom = (names: readonly string[]): number =>
    removed.filter((entry) => entry.kind === 'row' && names.includes(entry.collection)).length;
  const models = before.collections.flatMap(({ oldName, newName, old, new: renamed }) => {
    const held = (old ?? 0) + (renamed ?? 0);
    const taken = removedFrom([oldName, newName]);
    const holds = now.get(newName) ?? 0;
    const heldUnder = (renamed ?? 0) > 0 ? newName : oldName;
    return holds === held - taken
      ? []
      : [
          `${newName} holds ${holds} documents; expected ${held - taken} (${heldUnder} held ${held}, the clean-up removed ${taken})`,
        ];
  });
  const leftAlone = before.countedOnly.flatMap(({ name, documents: held }) => {
    const holds = now.get(name) ?? 0;
    return holds === (held ?? 0)
      ? []
      : [`${name} holds ${holds} documents; it is left alone and held ${held ?? 0}`];
  });
  return [...models, ...leftAlone];
};
