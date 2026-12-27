/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toRow, type Row } from '@fakefour/data-models';

import { BOARD_CATEGORIES, toBoardCategory } from '@/lib/constants/board-categories';
import type { BoardCategory, StoredBoardCategory } from '@/lib/constants/board-categories';
import { dataModel } from '@/lib/mongoose';
import type { ArchivedBoardPicks, BoardArchivedPickRecord } from '@/lib/types/domain/board-archive';

import { toDataError } from './map-mongo-error';

import type { AssertExact } from './drift';

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _PickDrift = AssertExact<BoardArchivedPickRecord, Row<'boardArchivedPick'>>;
const _pickDrift: _PickDrift = true;

/**
 * The tags and categories a moderator archived. No topic is written when one
 * is archived, so each read of the topics takes these and leaves them out:
 * a tag is on no topic, and a category's topics are under General. A stored
 * category the board does not have is left out.
 */
export const readArchivedPicks = async (): Promise<ArchivedBoardPicks> => {
  const stored = await dataModel('boardArchivedPick').find({}).lean();
  const rows = stored.map((row) => toRow('boardArchivedPick', row));
  const valuesOf = (kind: BoardArchivedPickRecord['kind']): string[] =>
    rows.filter((row) => row.kind === kind).map(({ value }) => value);
  const named = valuesOf('category');

  return {
    tags: valuesOf('tag'),
    categories: BOARD_CATEGORIES.filter((category) => named.includes(category)),
  };
};

/** Run a write that lists a tag or category, and say whether it did: not one that is listed already. */
export const unlessListed = async (list: () => Promise<void>): Promise<boolean> => {
  try {
    await list();
    return true;
  } catch (error) {
    if (toDataError(error).code === 'DUPLICATE') {
      return false;
    }

    throw error;
  }
};

/**
 * A topic as a reader is shown it: without what a moderator archived, and
 * under General when it is stored with a category the board does not have.
 */
export const withoutArchivedPicks = <T extends { tags: string[]; category: StoredBoardCategory }>(
  topic: T,
  { tags, categories }: ArchivedBoardPicks
): Omit<T, 'category'> & { category: BoardCategory } => {
  const category = toBoardCategory(topic.category);

  return {
    ...topic,
    tags: topic.tags.filter((tag) => !tags.includes(tag)),
    category: categories.includes(category) ? 'GENERAL' : category,
  };
};

/**
 * The topics {@link withoutArchivedPicks} shows under any of these
 * categories. An archived category shows none. General is told by what it is
 * not: it has every topic that no other category shows, whatever is stored.
 */
export const boardTopicShownUnder = (
  shown: readonly BoardCategory[],
  { categories }: ArchivedBoardPicks
): object => {
  const inUse = BOARD_CATEGORIES.filter((category) => !categories.includes(category));

  return shown.includes('GENERAL')
    ? { category: { $nin: inUse.filter((category) => !shown.includes(category)) } }
    : { category: { $in: inUse.filter((category) => shown.includes(category)) } };
};
