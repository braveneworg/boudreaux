/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toRow } from '@fakefour/data-models';

import type { ArchivedBoardPicks } from '@/lib/types/domain/board-archive';
import type { BoardTopicWithCreatorRecord } from '@/lib/types/domain/board-records';

import { withoutArchivedPicks } from './board-archived-picks';
import { authorsById } from './board-rows';
import { joinRows } from './join-rows';

/**
 * How stored topics are answered: each as a reader is shown it, with its
 * creator. One whose creator is not stored is left out.
 */
export const shownTopics =
  (archived: ArchivedBoardPicks) =>
  async (stored: object[]): Promise<BoardTopicWithCreatorRecord[]> => {
    const topics = stored.map((topic) =>
      withoutArchivedPicks(toRow('boardTopic', topic), archived)
    );
    const creators = await authorsById(topics.map(({ creatorId }) => creatorId));
    return joinRows(
      topics,
      creators,
      ({ creatorId }) => creatorId,
      (topic, creator) => ({ ...topic, creator })
    );
  };
