/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { soonAfter, type Span } from './calendar';
import { botsWith } from './cast';
import { UNWANTED_ADDRESS } from './compose';

import type { SeededRandom } from './random';

/** A bot's message that waits for a moderator. */
export interface HeldMessage {
  id: string;
  topicId: string;
  at: Date;
  text: string;
}

export interface PlannedDecision {
  messageId: string;
  topicId: string;
  /** The username of the moderator who decides. */
  moderator: string;
  decision: 'approve' | 'remove';
  at: Date;
}

interface DecisionsInput {
  held: readonly HeldMessage[];
  span: Span;
  random: SeededRandom;
}

/** What the moderators decide on everything that waits: one of them for each topic. */
export const planDecisions = ({ held, span, random }: DecisionsInput): PlannedDecision[] => {
  const moderators = botsWith('moderator');
  const topicIds = [...new Set(held.map(({ topicId }) => topicId))];

  return held.map(({ id, topicId, at, text }) => {
    const decided = Math.min(soonAfter(at, random).getTime(), span.to.getTime());
    return {
      messageId: id,
      topicId,
      moderator: moderators.at(topicIds.indexOf(topicId) % moderators.length)?.username ?? '',
      decision: text.includes(UNWANTED_ADDRESS) ? 'remove' : 'approve',
      // One posted by a run that stopped has the date it was really posted on.
      at: new Date(Math.max(decided, at.getTime())),
    };
  });
};
