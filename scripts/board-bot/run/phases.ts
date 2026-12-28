/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { startTopic } from '../browser/topic-form';
import { inLanes } from './lanes';
import { fileFor } from './post-file';
import { doDeeds, progressOf, tellOfFailures, type Shift } from './shift';

import type { PlannedDecision } from '../plan/decisions';
import type { SeededRandom } from '../plan/random';
import type { PlannedReply } from '../plan/replies';
import type { PlannedThread } from '../plan/threads';
import type { PlannedTopic } from '../plan/topics';
import type { PlannedVote } from '../plan/votes';
import type { BoardState } from './board-state';

/** The bots' ids and the topics' titles, by which a deed is dated and a page read. */
export interface Names {
  ids: BoardState['ids'];
  titles: ReadonlyMap<string, string>;
}

const idOf = ({ ids }: Names, username: string): string => {
  const id = ids.get(username);
  if (!id) throw new Error(`${username} has no account`);
  return id;
};

/** Has each bot start the topic it is down for. */
export const startTopics = async (
  shift: Shift,
  topics: readonly PlannedTopic[],
  names: Names
): Promise<void> => {
  const { database, dates, desk, lanes, say } = shift;
  const progress = progressOf(say, 'topics', topics.length);

  const failures = await inLanes(topics, lanes, async (topic) => {
    const page = await desk.open(topic.creator, '/community');
    try {
      await startTopic(page, topic);
    } finally {
      await page.context().close();
    }
    const creatorId = idOf(names, topic.creator);
    const { id } = await database.get('boardTopic', { creatorId, title: topic.title });
    await dates.topic(id, topic.at);
    progress.done();
  });
  tellOfFailures(say, failures);
};

interface ThreadParts {
  names: Names;
  clipsFolder: string;
  random: SeededRandom;
}

/** Has the bots post threads. A clip keeps the date it is posted on: it shows a full board. */
export const postThreads = (
  shift: Shift,
  threads: readonly PlannedThread[],
  { names, clipsFolder, random }: ThreadParts
): Promise<void> =>
  doDeeds(shift, {
    what: 'threads',
    deeds: threads.map((thread) => ({ ...thread, username: thread.author })),
    titles: names.titles,
    target: () => null,
    perform: async (topic, { author, topicId, at, body, content }) => {
      const since = new Date();
      await topic.post(body, await fileFor(content, { clipsFolder, random }));
      const authorId = idOf(names, author);
      await shift.dates.posted(
        { authorId, topicId, parentId: null, since },
        content.kind === 'clip' ? since : at
      );
    },
  });

/** Has the moderators let through or remove what waits for them. */
export const decideHeld = (
  shift: Shift,
  decisions: readonly PlannedDecision[],
  { titles }: Names
): Promise<void> =>
  doDeeds(shift, {
    what: 'decisions',
    deeds: decisions.map((decision) => ({ ...decision, username: decision.moderator })),
    titles,
    target: ({ messageId }) => messageId,
    perform: async (topic, { messageId, decision, at }) => {
      await topic.decide(messageId, decision);
      await shift.dates.decision(messageId, at);
    },
  });

type Answer =
  | (PlannedReply & { username: string; kind: 'reply' })
  | (PlannedVote & { username: string; kind: 'vote' });

/** What is said and voted about messages that are there. */
interface Answers {
  replies: readonly PlannedReply[];
  votes: readonly PlannedVote[];
}

/** Has the bots answer and vote: both are done to messages that are there, so one visit serves. */
export const answerAndVote = (
  shift: Shift,
  { replies, votes }: Answers,
  names: Names
): Promise<void> =>
  doDeeds<Answer>(shift, {
    what: 'replies and votes',
    deeds: [
      ...replies.map((reply) => ({ ...reply, username: reply.author, kind: 'reply' as const })),
      ...votes.map((vote) => ({ ...vote, username: vote.voter, kind: 'vote' as const })),
    ],
    titles: names.titles,
    target: (deed) => (deed.kind === 'reply' ? deed.parentId : deed.messageId),
    perform: async (topic, deed) => {
      if (deed.kind === 'reply') {
        const { topicId, parentId, author, body, at } = deed;
        const since = new Date();
        await topic.reply(parentId, body);
        await shift.dates.posted({ authorId: idOf(names, author), topicId, parentId, since }, at);
        return;
      }
      await topic.vote(deed.messageId, deed.value);
      const { messageId, at } = deed;
      await shift.dates.vote({ messageId, userId: idOf(names, deed.voter) }, at);
    },
  });
