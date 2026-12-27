/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';

import { boardMessageFilter } from './board-message-filter';
import { boardTopicFilter } from './board-topic-filter';
import { allOf, containsText, isPresent } from './filter-kit';

/** The archived topics and the archived messages a search finds, each as a filter. */
interface ArchiveFilters {
  topics: object;
  messages: object;
}

/** The `@` someone may start a username with. */
const LEADING_AT = /^@+/;

/**
 * What of the archive a term finds. A topic is found by its title, by who
 * started it, and by what was said in it and who said it; a message by its
 * words, its author, its topic's title, and what the replies that went with
 * it say. An empty term finds everything.
 *
 * The ids are used as the driver answers them, because the filters go into
 * a pipeline, which the schema does not cast.
 */
export const boardArchiveMatching = async (term: string): Promise<ArchiveFilters> => {
  const text = term.trim().replace(LEADING_AT, '');
  if (text === '') {
    return { topics: boardTopicFilter.archived, messages: boardMessageFilter.archived };
  }

  const words = containsText(text);
  const [userIds, titledIds] = await Promise.all([
    dataModel('user').distinct('_id', { username: words }),
    dataModel('boardTopic').distinct('_id', { title: words }),
  ]);
  const said = { $or: [{ bodyText: words }, { authorId: { $in: userIds } }] };
  const [saidInIds, repliedInIds] = await Promise.all([
    dataModel('boardMessage').distinct('topicId', allOf(isPresent('topicArchivedAt'), said)),
    dataModel('boardMessage').distinct('parentId', allOf(isPresent('threadArchivedAt'), said)),
  ]);

  return {
    topics: allOf(boardTopicFilter.archived, {
      $or: [{ title: words }, { creatorId: { $in: userIds } }, { _id: { $in: saidInIds } }],
    }),
    messages: allOf(boardMessageFilter.archived, {
      $or: [said, { topicId: { $in: titledIds } }, { _id: { $in: repliedInIds } }],
    }),
  };
};
