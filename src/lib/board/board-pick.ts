/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { normalizeBoardTag } from '@/lib/constants/board';
import {
  BOARD_CATEGORIES,
  STORED_BOARD_CATEGORIES,
  boardCategoryLabel,
  toBoardCategory,
} from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';

/**
 * The one topic tag or topic category a reader narrows the topic list to.
 * It is named the same way in the board's address and in the request for
 * the list, so both are written here. An address is read here too, and
 * forgives what it cannot read; a request is read by
 * `boardTopicListQuerySchema`, which refuses it. Imported by client
 * components, so it must stay free of `server-only`.
 */
export type BoardTopicPick =
  { kind: 'tag'; value: string } | { kind: 'category'; value: BoardCategory };

/** A stored or sent tag or category as a pick, or `null` for a category the board does not have. */
export const toBoardPick = ({
  kind,
  value,
}: {
  kind: BoardTopicPick['kind'];
  value: string;
}): BoardTopicPick | null => {
  if (kind === 'tag') {
    return { kind, value };
  }

  const category = BOARD_CATEGORIES.find((known) => known === value);

  return category === undefined ? null : { kind, value: category };
};

/** A pick as query parameters: `tag=flexi`, or `category=vinyl`. None for no pick. */
export const boardPickParams = (pick: BoardTopicPick | null): Record<string, string> =>
  pick === null ? {} : { [pick.kind]: pick.value.toLowerCase() };

/**
 * Read the pick a query string names, or `null`. Nothing here is trusted: a
 * tag is tidied as a stored one is, a retired category is read as General,
 * where its topics are, and one the board never had is no pick. A query that
 * names both a tag and a category is read as the tag.
 */
export const readBoardPick = (params: {
  get: (name: string) => string | null;
}): BoardTopicPick | null => {
  const tag = normalizeBoardTag(params.get('tag') ?? '');
  if (tag !== '') {
    return { kind: 'tag', value: tag };
  }

  const named = (params.get('category') ?? '').toUpperCase();
  const category = STORED_BOARD_CATEGORIES.find((known) => known === named);

  return category === undefined ? null : { kind: 'category', value: toBoardCategory(category) };
};

/** A pick as its chip shows it: `#flexi`, or `Vinyl`. */
export const boardPickName = ({ kind, value }: BoardTopicPick): string =>
  kind === 'tag' ? `#${value}` : boardCategoryLabel(value);

/** Whether two picks are the same tag, or the same category. */
export const isSameBoardPick = (pick: BoardTopicPick, other: BoardTopicPick | null): boolean =>
  other !== null && pick.kind === other.kind && pick.value === other.value;
