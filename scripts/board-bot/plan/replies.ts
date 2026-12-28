/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { minuteBook, soonAfter, type Span, type Written } from './calendar';
import { circleOf } from './circle';
import { composeReply } from './compose';

import type { Body } from './body';
import type { SeededRandom } from './random';

const HOUR_MS = 60 * 60 * 1000;
/** The most replies one thread gets; the fewest is one, so the middle is three. */
const MOST = 5;

/** A bot's thread that every reader can see, as it stands. */
export interface ThreadState {
  id: string;
  topicId: string;
  author: string;
  /** When every reader could first see it: once it was let through, if it had to wait. */
  at: Date;
  replies: number;
}

export interface PlannedReply {
  topicId: string;
  parentId: string;
  author: string;
  at: Date;
  body: Body;
}

interface RepliesInput {
  threads: readonly ThreadState[];
  /** How many replies there should be in all. */
  target: number;
  already: readonly Written[];
  span: Span;
  random: SeededRandom;
}

/**
 * The replies that are missing, each thread's in the order they are dated.
 * A thread that has some already is left as it is.
 */
export const planReplies = ({
  threads,
  target,
  already,
  span,
  random,
}: RepliesInput): PlannedReply[] => {
  const book = minuteBook(already);
  const missing = target - threads.reduce((sum, { replies }) => sum + replies, 0);

  /** One thread's replies; fewer than asked for when the year ends first. */
  const answersTo = (thread: ThreadState, count: number): PlannedReply[] => {
    const circle = circleOf(thread.topicId);
    const answers: PlannedReply[] = [];
    let last: Written = thread;
    while (answers.length < count) {
      const author = random.pick(
        circle.filter(({ username }) => username !== last.author)
      ).username;
      const at = book.claim(author, soonAfter(last.at, random));
      if (at > span.to) return answers;
      answers.push({
        topicId: thread.topicId,
        parentId: thread.id,
        author,
        at,
        body: composeReply({ to: last.author, random }),
      });
      last = { author, at };
    }
    return answers;
  };

  const open = random.shuffled(
    threads.filter(({ replies, at }) => replies === 0 && at.getTime() < span.to.getTime() - HOUR_MS)
  );
  const planned: PlannedReply[] = [];
  for (const thread of open) {
    if (planned.length >= missing) break;
    planned.push(...answersTo(thread, Math.min(1 + random.below(MOST), missing - planned.length)));
  }
  return planned;
};
