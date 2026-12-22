/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import type { BoardTopicActivity } from '@/lib/types/domain/board-records';

/**
 * How many messages, or votes, a filter finds in each topic. The filter goes
 * into an aggregate pipeline, which the schema does not cast: an id in it has
 * to be one as stored (`storedIdOf`).
 */
export const countByTopic = async (
  model: 'boardMessage' | 'boardVote',
  filter: Record<string, unknown>
): Promise<BoardTopicActivity[]> => {
  const groups = await dataModel(model).aggregate<{ _id: unknown; count: number }>([
    { $match: filter },
    { $group: { _id: '$topicId', count: { $sum: 1 } } },
  ]);
  return groups.map(({ _id, count }) => ({ topicId: String(_id), count }));
};
