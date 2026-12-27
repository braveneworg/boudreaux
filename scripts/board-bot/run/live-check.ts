/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

const LIVE_TOPICS = 'https://fakefourrecords.com/api/board/topics?sort=recent&take=40';
const PATIENCE_MS = 15_000;

const topicListSchema = z.object({ rows: z.array(z.object({ id: z.string() })) });

/** The ids of the topics the live site shows anyone, or null when it does not answer. */
export const readLiveTopicIds = async (fetchFn: typeof fetch = fetch): Promise<string[] | null> => {
  try {
    const answer = await fetchFn(LIVE_TOPICS, { signal: AbortSignal.timeout(PATIENCE_MS) });
    const parsed = topicListSchema.safeParse(await answer.json());
    return answer.ok && parsed.success ? parsed.data.rows.map(({ id }) => id) : null;
  } catch {
    return null;
  }
};

interface PlaceCheck {
  isLive: boolean;
  liveIds: readonly string[] | null;
  /** The ids of the topics in the database the run is about to write to. */
  storedIds: readonly string[];
}

/**
 * Compares the run's board with the live one, so that no run writes to the
 * live database without `--live`, nor to some other one with it.
 *
 * @throws When the two do not go together, or a live run cannot be checked.
 */
export const checkPlace = ({ isLive, liveIds, storedIds }: PlaceCheck): void => {
  const isSameBoard = liveIds?.some((id) => storedIds.includes(id)) ?? false;

  if (!isLive) {
    if (isSameBoard) throw new Error('This is the live database, and --live was not given');
    return;
  }
  if (liveIds === null) {
    throw new Error('The live board could not be read, so the database could not be checked');
  }
  if (!isSameBoard) throw new Error('The database in the env file is not the live one');
};
