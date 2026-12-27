/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardViewer } from '@/lib/types/domain/board';
import type { ArchivedBoardPicks } from '@/lib/types/domain/board-archive';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import type { BoardPictureRecord } from '@/lib/types/domain/board-picture';
import type {
  BoardAuthorRecord,
  BoardMemberRecord,
  BoardMessageWithAuthorRecord,
  BoardTopicWithCreatorRecord,
} from '@/lib/types/domain/board-records';

/** What the board's service specs share: stored rows, a member, and a way to read a failure. */

export const BOARD_FIXTURE_NOW = new Date('2026-12-17T12:00:00.000Z');

export const BOARD_ANN: BoardAuthorRecord = {
  id: 'u1',
  username: 'ann',
  email: 'ann@example.com',
};
export const BOARD_BOB: BoardAuthorRecord = {
  id: 'u2',
  username: 'bob',
  email: 'bob@example.com',
};

/** Ann as a member in good standing: no role, not removed. */
export const BOARD_MEMBER_VIEWER: BoardViewer = {
  id: 'u1',
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};

/** The stored member row of a user in good standing: no role, not removed, no leave to attach. */
export const boardMemberRecord = (over: Partial<BoardMemberRecord> = {}): BoardMemberRecord => ({
  id: 'b'.repeat(24),
  userId: 'a'.repeat(24),
  role: 'MEMBER',
  removedAt: null,
  removedBy: null,
  announcementsReadAt: null,
  attachAllowedAt: null,
  attachAllowedBy: null,
  attachExemptAt: null,
  attachExemptBy: null,
  createdAt: BOARD_FIXTURE_NOW,
  updatedAt: BOARD_FIXTURE_NOW,
  ...over,
});

/** A stored draft: an audio file whose upload was confirmed and has not been re-encoded. */
export const boardAttachmentRecord = (
  over: Partial<BoardAttachmentRecord> = {}
): BoardAttachmentRecord => ({
  id: 'c'.repeat(24),
  authorId: 'a'.repeat(24),
  messageId: null,
  kind: 'AUDIO',
  fileName: 'take.mp3',
  uploadKey: `uploads/${'a'.repeat(24)}/11111111-2222-3333`,
  uploadBytes: 2048,
  uploadType: 'audio/mpeg',
  copyKey: null,
  cardKey: null,
  posterKey: null,
  copyBytes: null,
  width: null,
  height: null,
  durationSeconds: null,
  reencodeStatus: null,
  reencodeError: null,
  reencodeStartedAt: null,
  reencodeJobToken: null,
  reencodeProgress: null,
  discardedAt: null,
  createdAt: BOARD_FIXTURE_NOW,
  ...over,
});

/** A stored picture, re-encoded and waiting to be posted. */
export const boardPictureRecord = (
  id: string,
  over: Partial<BoardPictureRecord> = {}
): BoardPictureRecord => ({
  id,
  authorId: 'u1',
  messageId: null,
  alt: '',
  songFileId: null,
  uploadKey: `uploads/u1/${id}`,
  uploadBytes: 2048,
  uploadType: 'image/jpeg',
  copyKey: `copies/u1/${id}/copy.jpg`,
  cardKey: `copies/u1/${id}/card.webp`,
  copyBytes: 1024,
  width: 1200,
  height: 800,
  reencodeStatus: 'succeeded',
  reencodeError: null,
  reencodeStartedAt: null,
  reencodeJobToken: null,
  reencodeProgress: null,
  createdAt: BOARD_FIXTURE_NOW,
  ...over,
});

/** A stored, approved message by Bob. The last character of its id sets its second. */
export const boardMessageRecord = (
  id: string,
  over: Partial<BoardMessageWithAuthorRecord> = {}
): BoardMessageWithAuthorRecord => ({
  id,
  topicId: 't1',
  authorId: 'u2',
  parentId: null,
  bodyHtml: `<p>${id}</p>`,
  bodyText: id,
  hasLink: false,
  status: 'APPROVED',
  decidedAt: null,
  decidedBy: null,
  hiddenAt: null,
  archivedAt: null,
  archivedBy: null,
  threadArchivedAt: null,
  topicArchivedAt: null,
  upCount: 0,
  downCount: 0,
  replyCount: 0,
  isDescription: false,
  createdAt: new Date(`2026-12-17T10:00:0${id.slice(-1)}.000Z`),
  updatedAt: BOARD_FIXTURE_NOW,
  author: BOARD_BOB,
  ...over,
});

/** A stored, listed topic that Ann created. */
export const boardTopicRecord = (
  id: string,
  over: Partial<BoardTopicWithCreatorRecord> = {}
): BoardTopicWithCreatorRecord => ({
  id,
  creatorId: 'u1',
  title: `Topic ${id}`,
  description: 'About it.',
  category: 'GENERAL',
  tags: ['one'],
  accent: 'yellow',
  replyCount: 0,
  creatorRemovedAt: null,
  archivedAt: null,
  archivedBy: null,
  createdAt: BOARD_FIXTURE_NOW,
  updatedAt: BOARD_FIXTURE_NOW,
  creator: BOARD_ANN,
  ...over,
});

export interface BoardFailure {
  code?: string;
  message?: string;
  field?: string;
}

/** A refusal with the class it was raised as, by its name. */
export interface BoardRefusal extends BoardFailure {
  name?: string;
}

const failureFields = ({ code, message, field }: BoardFailure): BoardFailure => ({
  code,
  message,
  ...(field !== undefined && { field }),
});

/** What a rejected call failed with: its code, its message, and its field when it names one. */
export const boardFailureOf = async (promise: Promise<unknown>): Promise<BoardFailure> =>
  promise.then(() => ({}), failureFields);

/** What a rejected call failed with, as {@link boardFailureOf} reads it, and the error's class by its name. */
export const boardRefusalOf = async (promise: Promise<unknown>): Promise<BoardRefusal> =>
  promise.then(
    () => ({}),
    (error: BoardRefusal) => ({ name: error.name, ...failureFields(error) })
  );

/** A board rule's refusal that names no field, in words written for whoever asked. */
export const boardRuleRefusal = (message: string, code = 'INVALID_INPUT'): BoardRefusal => ({
  name: 'BoardRuleError',
  code,
  message,
});

/** What a read of the topics leaves out while no moderator has archived a tag or category. */
export const NOTHING_ARCHIVED: ArchivedBoardPicks = { tags: [], categories: [] };
