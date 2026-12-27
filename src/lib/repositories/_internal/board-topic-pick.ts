/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type { ArchivedBoardPicks } from '@/lib/types/domain/board-archive';

import { storedCategoriesUnder } from './board-archived-picks';

import type { PipelineStage } from 'mongoose';

/**
 * The topics that have the tag, or are shown in the category, a reader
 * picked. One a moderator archived has none.
 */
export const boardTopicWith = (
  { kind, value }: BoardTopicPick,
  archived: ArchivedBoardPicks
): object =>
  kind === 'tag'
    ? { tags: { $in: archived.tags.includes(value) ? [] : [value] } }
    : { category: { $in: storedCategoriesUnder([value], archived) } };

/** The newest first. The id breaks a tie, so the order never changes between pages. */
const NEWEST_FIRST = { createdAt: -1, _id: -1 } as const;

/** A topic's tags as they are shown, in their order. */
const shownTags = ({ tags }: ArchivedBoardPicks): object => ({
  $filter: {
    input: '$tags',
    as: 'tag',
    cond: { $not: [{ $in: ['$$tag', { $literal: [...tags] }] }] },
  },
});

/**
 * The order of the topics with a tag or in a category. A tag's are ordered
 * by its place among the tags each topic is shown with, those that name it first ahead.
 * A topic has one category, so nothing comes before the date there.
 */
export const boardPickOrder = (
  { kind, value }: BoardTopicPick,
  archived: ArchivedBoardPicks
): PipelineStage[] =>
  kind === 'tag'
    ? [
        // A literal, or a value that starts with `$` would be read as a field.
        { $set: { tagPlace: { $indexOfArray: [shownTags(archived), { $literal: value }] } } },
        { $sort: { tagPlace: 1, ...NEWEST_FIRST } },
      ]
    : [{ $sort: NEWEST_FIRST }];
