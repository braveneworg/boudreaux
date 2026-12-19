/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicActivity } from '@/lib/types/domain/board-records';

/**
 * What "Trending" means on the board (ADR-0032): a topic's public messages
 * plus the votes cast in it over the trending period. Pure, so the rule can
 * be read and tested apart from the reads that feed it.
 */

/**
 * The ids of the most active topics, the most active first. Two topics as
 * active as each other are placed newest first: ids rise in the order topics
 * were started.
 *
 * @param messages - Public messages written in each topic over the period.
 * @param votes - Votes cast in each topic over the period.
 * @param limit - How many topics to rank at most.
 */
export const rankTrending = (
  messages: BoardTopicActivity[],
  votes: BoardTopicActivity[],
  limit: number
): string[] => {
  const scores = new Map<string, number>();
  for (const { topicId, count } of [...messages, ...votes]) {
    scores.set(topicId, (scores.get(topicId) ?? 0) + count);
  }

  return [...scores]
    .toSorted(([idA, a], [idB, b]) => b - a || idB.localeCompare(idA))
    .slice(0, limit)
    .map(([topicId]) => topicId);
};

/** The rows in the order of a ranking of their ids, as a new list. */
export const inTrendingOrder = <T extends { id: string }>(rows: T[], ranking: string[]): T[] => {
  const place = new Map(ranking.map((id, index) => [id, index]));

  return rows.toSorted((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
};
