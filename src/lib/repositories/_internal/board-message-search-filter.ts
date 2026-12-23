/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageTerm } from '@/lib/types/domain/board-records';

import { boardMessageFilter } from './board-message-filter';
import { allOf, containsText } from './filter-kit';

/**
 * The public messages a search term finds (ADR-0032), in the three sets the
 * search reads. A message is found by its own words or its author, or by
 * the topic it is in. One found both ways is in `direct` only, so the two
 * lists never repeat a message and `any` counts each once. Proved by
 * `board-message-search.contract.spec.ts`.
 */
export const boardMessageSearchFilters = ({
  text,
  authorIds,
  topicIds,
}: BoardMessageTerm): { direct: object; byTopic: object; any: object } => {
  const ownWordsOrAuthor = {
    $or: [
      { bodyText: containsText(text) },
      ...(authorIds.length === 0 ? [] : [{ authorId: { $in: authorIds } }]),
    ],
  };
  const inTopics = { topicId: { $in: topicIds } };

  return {
    /** Found by what it says or who wrote it. */
    direct: allOf(boardMessageFilter.public, ownWordsOrAuthor),
    /** Found only by the topic it is in. */
    byTopic: allOf(boardMessageFilter.public, inTopics, { $nor: [ownWordsOrAuthor] }),
    /** Every message the term finds. */
    any: allOf(boardMessageFilter.public, { $or: [ownWordsOrAuthor, inTopics] }),
  };
};
