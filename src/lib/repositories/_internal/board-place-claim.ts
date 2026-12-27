/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import { boardMessageFilter } from './board-message-filter';
import { boardTopicFilter } from './board-topic-filter';
import { claimRow } from './claim-row';

import type { BoardMessagePlace } from './board-counts';
import type { ClientSession } from 'mongoose';

const ARCHIVED_MESSAGE = 'That conversation is no longer here.';

/**
 * Claim the topic a message is about to be written in, and the message it
 * replies to, and refuse the write when a moderator archived either. The
 * service checks both too, but as they were read before the transaction:
 * archiving stamps the messages that are there, so without the claim one
 * stored in between would stay in the open. With it the two conflict, and
 * whichever runs second sees the other. Members who write in one topic at
 * once run in turn. Proved by `board-archive-races.contract.spec.ts`.
 *
 * @throws DataError `NOT_FOUND` when either is not stored, and, in words
 *   written for the member, when either was archived.
 */
export const claimOpenPlace = async (
  { topicId, parentId }: BoardMessagePlace,
  session: ClientSession
): Promise<void> => {
  const now = new Date();
  await claimRow('boardTopic', { _id: topicId }, now, session).orFail();
  const archivedTopics = await dataModel('boardTopic')
    .countDocuments({ _id: topicId, ...boardTopicFilter.archived })
    .session(session);

  let archivedThreads = 0;
  if (parentId !== null) {
    await claimRow('boardMessage', { _id: parentId }, now, session).orFail();
    archivedThreads = await dataModel('boardMessage')
      .countDocuments({ _id: parentId, ...boardMessageFilter.archived })
      .session(session);
  }

  if (archivedTopics + archivedThreads > 0) {
    throw new DataError('NOT_FOUND', ARCHIVED_MESSAGE);
  }
};
