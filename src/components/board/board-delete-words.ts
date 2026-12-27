/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardPickName } from '@/lib/board/board-pick';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type { BoardArchiveSubject } from '@/lib/types/domain/board-archive';

/** A message to delete, with what its question says of it. */
interface DeletableMessage {
  kind: 'message';
  id: string;
  isReply: boolean;
  /** How many public replies go with it. */
  replyCount: number;
  /** Who wrote it; `null` for a member without a username. */
  authorName: string | null;
}

/** What a moderator can delete from the board, as its button is told of it. */
export type BoardDeletable = { kind: 'topic'; id: string } | DeletableMessage | BoardTopicPick;

/** What a delete button and its question say. */
interface DeleteWords {
  /** The button's accessible name. */
  control: string;
  title: string;
  /** What leaves the board, whichever way it is deleted. */
  description: string;
}

const messageWords = ({ isReply, replyCount, authorName }: DeletableMessage): DeleteWords => {
  const name = isReply ? 'reply' : 'message';
  const replies = replyCount === 1 ? 'its reply' : `its ${replyCount} replies`;

  return {
    control: `Delete the ${name} by ${authorName ?? 'a member'}`,
    title: `Delete this ${name}?`,
    description:
      replyCount > 0
        ? `The ${name} and ${replies} leave the board.`
        : `The ${name} leaves the board.`,
  };
};

/** The words for what is being deleted. */
export const deleteWordsOf = (subject: BoardDeletable): DeleteWords => {
  switch (subject.kind) {
    case 'topic':
      return {
        control: 'Delete this topic',
        title: 'Delete this topic?',
        description: 'The topic and every message in it leave the board.',
      };
    case 'message':
      return messageWords(subject);
    case 'tag':
      return {
        control: `Delete the tag ${boardPickName(subject)}`,
        title: `Delete the tag ${boardPickName(subject)}?`,
        description: 'It comes off every topic that has it, and nobody can use it.',
      };
    case 'category':
      return {
        control: `Delete the category ${boardPickName(subject)}`,
        title: `Delete the category ${boardPickName(subject)}?`,
        description: 'Its topics move to General, and nobody can choose it.',
      };
  }
};

/** What of a subject its action is given. */
export const archiveSubjectOf = (subject: BoardDeletable): BoardArchiveSubject =>
  subject.kind === 'message' ? { kind: 'message', id: subject.id } : subject;
