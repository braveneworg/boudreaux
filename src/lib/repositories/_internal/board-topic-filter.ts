/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardSearchText } from '@/lib/board/board-search-text';
import { normalizeBoardTag } from '@/lib/constants/board';
import { boardCategoriesMatching } from '@/lib/constants/board-categories';
import { dataModel } from '@/lib/mongoose';
import type { ArchivedBoardPicks } from '@/lib/types/domain/board-archive';

import { boardTopicShownUnder } from './board-archived-picks';
import { containsText, isPresent, isUnset } from './filter-kit';

/**
 * Message board filters on topics (ADR-0032). `creatorRemovedAt` and
 * `archivedAt` are optional and absent on most topics, so "not removed" and
 * "not archived" are null or absent. Proved by
 * `board-topic-filter.contract.spec.ts`.
 */

const creatorOnBoard = isUnset('creatorRemovedAt');

export const boardTopicFilter = {
  /**
   * A topic the list shows: no moderator archived it, and its creator is on the board, or other members
   * have posted in it. A removed member's own messages are hidden and so
   * uncounted, which leaves a topic only they posted in at zero.
   */
  listed: { ...isUnset('archivedAt'), $or: [creatorOnBoard, { replyCount: { $gt: 0 } }] },
  /** A topic a moderator archived. */
  archived: isPresent('archivedAt'),
};

/** The ways a topic is about a text: by its title, a tag, or its category, as it is shown. */
const aboutClauses = (text: string, archived: ArchivedBoardPicks): object[] => {
  const tag = normalizeBoardTag(text);
  const categories = boardCategoriesMatching(text);

  return [
    { title: containsText(text) },
    ...(tag === '' || archived.tags.includes(tag) ? [] : [{ tags: tag }]),
    ...(categories.length === 0 ? [] : [boardTopicShownUnder(categories, archived)]),
  ];
};

/**
 * A topic the list's search finds for `term`: its title or its creator's
 * username contains it, a tag is exactly it, or its category's label
 * contains it, whatever the case. A term with no text filters nothing.
 *
 * A creator removed from the board is not named on the topic that stays
 * listed, so their username does not find it: a search that did would name
 * them all the same.
 *
 * The username is the creator's own record's, so the users it finds are read
 * first, and the filter names them.
 */
export const boardTopicMatching = async (
  term: string,
  archived: ArchivedBoardPicks
): Promise<object> => {
  const text = boardSearchText(term);
  if (text === '') {
    return {};
  }

  const creators = await dataModel('user')
    .find({ username: containsText(text) }, { _id: 1 })
    .lean();

  const [byTitle, ...byTagOrCategory] = aboutClauses(text, archived);

  return {
    $or: [
      byTitle,
      { creatorId: { $in: creators.map(({ _id }) => _id) }, ...creatorOnBoard },
      ...byTagOrCategory,
    ],
  };
};

/**
 * A topic a term is about: its title contains it, a tag is exactly it, or
 * its category's label contains it, whatever the case. Who started the topic
 * is no part of it. `null` for a term with no text, which is about nothing.
 */
export const boardTopicAbout = (term: string, archived: ArchivedBoardPicks): object | null => {
  const text = boardSearchText(term);

  return text === '' ? null : { $or: aboutClauses(text, archived) };
};
