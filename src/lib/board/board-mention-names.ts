/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardAuthor, BoardMessageView, BoardTopicView } from '@/lib/types/domain/board';

/**
 * The usernames a message in a topic can mention from the editor's list:
 * whoever started the topic, the people shown on its header, and whoever
 * wrote a message that is loaded. Each once, in alphabetical order. Any
 * other username can still be typed by hand after an @.
 *
 * @param topic - The open topic; `null` while none is.
 * @param messages - The topic's messages that are loaded.
 */
export const boardMentionNames = (
  topic: Pick<BoardTopicView, 'creator' | 'participants'> | null,
  messages: ReadonlyArray<Pick<BoardMessageView, 'author'>>
): string[] => {
  const people: Array<BoardAuthor | null> =
    topic === null
      ? []
      : [topic.creator, ...topic.participants, ...messages.map(({ author }) => author)];
  const names = people.flatMap((person) => (person?.username ? [person.username] : []));

  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
};
