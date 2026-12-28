/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The bots, and every message in the topics they started or wrote in, whoever wrote it. */
export interface ClearingRows {
  botIds: readonly string[];
  topics: ReadonlyArray<{ id: string; creatorId: string }>;
  messages: ReadonlyArray<{
    id: string;
    topicId: string;
    authorId: string;
    parentId: string | null;
  }>;
}

/** Rows, by what they are. */
interface Rows {
  topicIds: string[];
  messageIds: string[];
  botIds: string[];
}

/** What to delete, and what of the bots' own has to stay. */
export interface ClearingPlan extends Rows {
  kept: Rows;
}

/**
 * What the bots made and nobody else built on. A thread that a member
 * answered stays as it is, for their words are in it; so does the topic
 * around anything a member wrote, and the account of each bot whose words
 * or topic stay: deleting those would take the member's with them.
 */
export const planClearing = ({ botIds, topics, messages }: ClearingRows): ClearingPlan => {
  const bots = new Set(botIds);
  const members = messages.filter(({ authorId }) => !bots.has(authorId));
  const answered = new Set(members.map(({ parentId }) => parentId).filter((id) => id !== null));
  const livedIn = new Set(members.map(({ topicId }) => topicId));

  const own = messages.filter(({ authorId }) => bots.has(authorId));
  const stays = ({ id, parentId }: { id: string; parentId: string | null }): boolean =>
    answered.has(id) || (parentId !== null && answered.has(parentId));
  const keptMessages = own.filter(stays);

  const ownTopics = topics.filter(({ creatorId }) => bots.has(creatorId));
  const keptTopics = ownTopics.filter(({ id }) => livedIn.has(id));
  const keptBots = new Set([
    ...keptMessages.map(({ authorId }) => authorId),
    ...keptTopics.map(({ creatorId }) => creatorId),
  ]);

  return {
    topicIds: ownTopics.filter(({ id }) => !livedIn.has(id)).map(({ id }) => id),
    messageIds: own.filter((message) => !stays(message)).map(({ id }) => id),
    botIds: botIds.filter((id) => !keptBots.has(id)),
    kept: {
      topicIds: keptTopics.map(({ id }) => id),
      messageIds: keptMessages.map(({ id }) => id),
      botIds: botIds.filter((id) => keptBots.has(id)),
    },
  };
};
