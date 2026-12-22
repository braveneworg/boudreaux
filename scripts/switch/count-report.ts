/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CountReport } from './count-reads';

/** The model whose rows are never removed, even when orphaned (#984). */
const KEPT_CHILD = 'releasePurchase';

const shown = (documents: number | null): string => (documents === null ? 'none' : `${documents}`);

const section = (heading: string, lines: string[]): string[] => [
  heading,
  ...(lines.length > 0 ? lines : ['none']).map((line) => `  ${line}`),
  '',
];

/**
 * `count`'s report as lines: counts and the names of collections, models and
 * fields only, never a stored value. "none" for a collection means it does
 * not exist; for a section, that it holds nothing.
 */
export const formatCountReport = ({
  collections,
  orphans,
  unknownFields,
  retired,
  countedOnly,
  unlisted,
}: CountReport): string[] => [
  ...section(
    'Documents, old name → new name:',
    collections.map(
      ({ oldName, newName, old, new: renamed }) =>
        `${oldName} → ${newName}: ${shown(old)} → ${shown(renamed)}`
    )
  ),
  ...section(
    'Rows whose parent is not stored:',
    orphans.map(
      ({ parent, child, field, rule, rows }) =>
        `${child}.${field} → ${parent} (${rule}): ${rows}` +
        (child === KEPT_CHILD ? ', kept: purchases are never removed' : '')
    )
  ),
  ...section(
    'Fields no schema names:',
    unknownFields.map(
      ({ collection, field, documents }) => `${collection}.${field}: ${documents} documents`
    )
  ),
  ...section(
    'Retired collections, old name → new name:',
    retired.map(
      ({ oldName, newName, old, new: renamed, links }) =>
        `${oldName} → ${newName}: ${shown(old)} → ${shown(renamed)}` +
        links.map(({ model, field, rows }) => `; linked from ${model}.${field}: ${rows}`).join('')
    )
  ),
  ...section(
    'Counted only, never changed:',
    countedOnly.map(({ name, documents }) => `${name}: ${shown(documents)}`)
  ),
  ...section(
    'Collections no list names:',
    unlisted.map(({ name, documents }) => `${name}: ${documents}`)
  ),
];
