/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';

import { deleteRows, findRows, insertRow } from './contract-database';
import { sampleSeeder } from './sample-rows';

import type { SeedRow } from './documents';

/** A member with a row on the board, as a draft contract spec seeds one. */
export interface DraftHolder {
  userId: string;
  username: string;
}

type StoredAttachment = Pick<BoardAttachmentRecord, 'id' | 'messageId' | 'reencodeStatus'>;

interface BoardDraftScene {
  /** A member a moderator let attach, unless the row says otherwise. */
  seedHolder: (memberRow?: Partial<SeedRow<'boardMember'>>) => Promise<DraftHolder>;
  /** An attachment of an author's, re-encoded unless told otherwise: a draft, unless a message is named. */
  seedAttachment: (
    authorId: string,
    fields?: Partial<SeedRow<'boardAttachment'>>
  ) => Promise<string>;
  /** Someone else's topic, to post in. */
  seedTopic: () => Promise<string>;
  /** Every attachment a holder has, drafts and posted. */
  attachmentsOf: (holder: DraftHolder) => Promise<StoredAttachment[]>;
  /** Delete every row the scene stored, and what the specs stored for its holders. */
  removeScene: () => Promise<void>;
}

/** The moderator a scene's members were let attach by. They have no user row. */
export const DRAFT_SCENE_MODERATOR: BoardViewer = {
  id: 'f'.repeat(24),
  username: null,
  isAdmin: false,
  isModerator: true,
  isRemoved: false,
  attaches: 'freely',
};

/** The keys a scene's re-encoded attachment has: its copy, then its upload. */
export const draftSceneKeysOf = (authorId: string): string[] => [
  `copies/${authorId}/copy.mp3`,
  `uploads/${authorId}/upload`,
];

/**
 * Members, the attachments they hold and a topic to post in, for the draft
 * module's contract specs. Rows go in through the contract database, never
 * a repository.
 *
 * @param prefix - The spec's own, as `__contract:<uuid>:`.
 * @param at - When each member was let attach.
 */
export const boardDraftScene = (prefix: string, at: Date): BoardDraftScene => {
  const { seed, removeSeeded } = sampleSeeder(prefix);
  const holderIds: string[] = [];

  return {
    seedHolder: async (memberRow = {}) => {
      const username = `${prefix}member-${randomUUID()}`;
      const userId = await seed('user', { username });
      holderIds.push(userId);
      await insertRow('boardMember', {
        userId,
        attachAllowedAt: at,
        attachAllowedBy: DRAFT_SCENE_MODERATOR.id,
        ...memberRow,
      });

      return { userId, username };
    },
    seedAttachment: (authorId, fields = {}) => {
      const [copyKey, uploadKey = ''] = draftSceneKeysOf(authorId);

      return insertRow('boardAttachment', {
        authorId,
        kind: 'AUDIO',
        fileName: 'take.mp3',
        uploadKey,
        uploadBytes: 2048,
        uploadType: 'audio/mpeg',
        copyKey,
        reencodeStatus: 'succeeded',
        ...fields,
      });
    },
    seedTopic: async () => seed('boardTopic', { creatorId: await seed('user') }),
    attachmentsOf: ({ userId }) =>
      findRows('boardAttachment', { authorId: userId }, ['id', 'messageId', 'reencodeStatus']),
    removeScene: async () => {
      await deleteRows('boardAttachment', { authorId: holderIds });
      await deleteRows('boardMessage', { authorId: holderIds });
      await deleteRows('boardMember', { userId: holderIds });
      await removeSeeded();
    },
  };
};
