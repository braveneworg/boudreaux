/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { soonAfter, type Span } from './calendar';
import { BOTS } from './cast';

import type { SeededRandom } from './random';

const HOUR_MS = 60 * 60 * 1000;
const VOTERS = 10;
const UP = 0.88;
/** Over 1, a few messages gather many of the votes. */
const POPULARITY = 1.6;

/** A bot's message that every reader can see. */
export interface MessageState {
  id: string;
  topicId: string;
  author: string;
  at: Date;
}

export interface CastVote {
  messageId: string;
  voter: string;
}

export interface PlannedVote extends CastVote {
  topicId: string;
  value: 1 | -1;
  at: Date;
}

interface VotesInput {
  messages: readonly MessageState[];
  /** How many votes there should be in all. */
  target: number;
  /** The votes that are there. */
  cast: readonly CastVote[];
  span: Span;
  random: SeededRandom;
}

const nameOf = ({ messageId, voter }: CastVote): string => `${messageId} ${voter}`;

/**
 * The votes that are missing. A vote cast again is taken back, so none that
 * is there is planned twice.
 */
export const planVotes = ({ messages, target, cast, span, random }: VotesInput): PlannedVote[] => {
  const taken = new Set(cast.map(nameOf));
  const open = random.shuffled(
    messages.filter(({ at }) => at.getTime() < span.to.getTime() - HOUR_MS)
  );
  const voters = new Map(
    [...new Set(open.map(({ topicId }) => topicId))].map((topicId) => [
      topicId,
      random.shuffled(BOTS).slice(0, VOTERS),
    ])
  );
  const missing = Math.min(target - cast.length, open.length * (VOTERS - 1) - cast.length);
  const planned: PlannedVote[] = [];

  while (planned.length < missing) {
    const message = open[Math.floor(open.length * random.fraction() ** POPULARITY)];
    if (!message) break;
    const { id: messageId, topicId, author } = message;
    const voter = random.pick(voters.get(topicId) ?? BOTS).username;
    if (voter === author || taken.has(nameOf({ messageId, voter }))) continue;
    taken.add(nameOf({ messageId, voter }));
    const at = soonAfter(message.at, random);
    planned.push({
      messageId,
      topicId,
      voter,
      value: random.chance(UP) ? 1 : -1,
      at: at > span.to ? span.to : at,
    });
  }
  return planned;
};
