/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { PRISMA_LEFTOVERS, RETIRED } from './switch-names';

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

/**
 * Each retired collection still stored, under either name, and each one
 * Prisma left behind, with its documents: clean-up drops them all (#984).
 *
 * @param documents - each existing collection's name and document count
 */
export const retiredLeftIn = (documents: ReadonlyMap<string, number>): string[] =>
  [...RETIRED.flatMap(({ oldName, newName }) => [oldName, newName]), ...PRISMA_LEFTOVERS].flatMap(
    (name) => {
      const held = documents.get(name);
      return held === undefined ? [] : [`${name} (${held} documents)`];
    }
  );

/** What `verify` found: every list empty is a switch that kept what it meant to. */
export interface SwitchFindings {
  differences: string[];
  oldNames: string[];
  retiredLeft: string[];
  indexConflicts: string[];
  /** Declared indexes not stored yet; the next deploy makes them, so they are not a failure. */
  indexesMissing: number;
}

const listed = (heading: string, items: readonly string[], fine: string): string[] =>
  items.length === 0
    ? [`${heading}: ${fine}`]
    : [`${heading}:`, ...items.map((item) => `  ${item}`)];

/** The lines `verify` prints, and whether the switch passed. */
export const verifyReportOf = (findings: SwitchFindings): { passed: boolean; lines: string[] } => {
  const { differences, oldNames, retiredLeft, indexConflicts, indexesMissing } = findings;
  return {
    passed: [differences, oldNames, retiredLeft, indexConflicts].every((list) => list.length === 0),
    lines: [
      ...listed('Counts', differences, 'as expected'),
      ...listed('Old names left', oldNames, 'none'),
      ...listed('Retired collections left', retiredLeft, 'none'),
      ...listed('Indexes that would be dropped', indexConflicts, 'none'),
      `Indexes the next deploy creates: ${indexesMissing}`,
    ],
  };
};
