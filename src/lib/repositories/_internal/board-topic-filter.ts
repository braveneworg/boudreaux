/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCategoriesMatching, normalizeBoardTag } from '@/lib/constants/board';
import { dataModel } from '@/lib/mongoose';

import { containsText, isUnset } from './filter-kit';

/**
 * Message board filters on topics (ADR-0032). `creatorRemovedAt` is optional
 * and absent on most topics, so "not removed" is null or absent. Proved by
 * `board-topic-filter.contract.spec.ts`.
 */

const creatorOnBoard = isUnset('creatorRemovedAt');

export const boardTopicFilter = {
  /**
   * A topic the list shows: its creator is on the board, or other members
   * have posted in it. A removed member's own messages are hidden and so
   * uncounted, which leaves a topic only they posted in at zero.
   */
  listed: { $or: [creatorOnBoard, { replyCount: { $gt: 0 } }] },
};

/** The `@` or `#` someone may start a username or a tag with. */
const LEADING_SIGIL = /^[@#]+/;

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
export const boardTopicMatching = async (term: string): Promise<object> => {
  const text = term.trim().replace(LEADING_SIGIL, '').trim();
  if (text === '') {
    return {};
  }

  const contains = containsText(text);
  const creators = await dataModel('user').find({ username: contains }, { _id: 1 }).lean();
  const tag = normalizeBoardTag(text);
  const categories = boardCategoriesMatching(text);

  return {
    $or: [
      { title: contains },
      { creatorId: { $in: creators.map(({ _id }) => _id) }, ...creatorOnBoard },
      ...(tag === '' ? [] : [{ tags: tag }]),
      ...(categories.length === 0 ? [] : [{ category: { $in: categories } }]),
    ],
  };
};
