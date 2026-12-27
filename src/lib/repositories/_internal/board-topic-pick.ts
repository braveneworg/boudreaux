/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';

import type { PipelineStage } from 'mongoose';

/** The topics that have the tag, or are in the category, a reader picked. */
export const boardTopicWith = ({ kind, value }: BoardTopicPick): object =>
  kind === 'tag' ? { tags: value } : { category: value };

/** The newest first. The id breaks a tie, so the order never changes between pages. */
const NEWEST_FIRST = { createdAt: -1, _id: -1 } as const;

/**
 * The order of the topics with a tag or in a category. A tag's are ordered
 * by its place among each topic's own tags, those that name it first ahead.
 * A topic has one category, so nothing comes before the date there.
 */
export const boardPickOrder = ({ kind, value }: BoardTopicPick): PipelineStage[] =>
  kind === 'tag'
    ? [
        // A literal, or a value that starts with `$` would be read as a field.
        { $set: { tagPlace: { $indexOfArray: ['$tags', { $literal: value }] } } },
        { $sort: { tagPlace: 1, ...NEWEST_FIRST } },
      ]
    : [{ $sort: NEWEST_FIRST }];
