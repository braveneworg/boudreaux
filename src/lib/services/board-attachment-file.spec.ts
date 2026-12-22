/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { boardAttachmentFileUrl } from './board-attachment-file';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn(async () => null) },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return { canSeeBoardMessage, BoardMessageRepository: { findById: vi.fn(async () => null) } };
});
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
    previewUrl: vi.fn(async (key: string) => `https://private.example/${key}?signed`),
  },
}));

const ID = 'c'.repeat(24);
const COPY = 'copies/u2/a1/copy.mp4';
const POSTER = 'copies/u2/a1/poster.jpg';

const author: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: 'u2' };
const other: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: 'u3' };
const moderator: BoardViewer = { ...other, isModerator: true };

const posted = boardAttachmentRecord({
  id: ID,
  authorId: 'u2',
  messageId: 'm1',
  kind: 'VIDEO',
  copyKey: COPY,
  posterKey: POSTER,
  reencodeStatus: 'succeeded',
});
const held = boardMessageRecord('m1', { authorId: 'u2', status: 'HELD' });
const approved = boardMessageRecord('m1', { authorId: 'u2' });

const findAttachment = vi.mocked(BoardAttachmentRepository.findById);
const findMessage = vi.mocked(BoardMessageRepository.findById);

const urlFor = (
  viewer: BoardViewer | null,
  attachment: typeof posted | null,
  message: typeof held | null,
  part: 'copy' | 'poster' = 'copy'
): Promise<string | null> => {
  findAttachment.mockResolvedValueOnce(attachment);
  findMessage.mockResolvedValueOnce(message);

  return boardAttachmentFileUrl(viewer, ID, part);
};

// A case that stops before the message is read leaves its answer queued.
beforeEach(() => {
  findAttachment.mockReset();
  findMessage.mockReset();
});

describe('boardAttachmentFileUrl', () => {
  it.each([
    ['its author', author],
    ['a moderator', moderator],
  ])('answers %s a short-lived link to a held message’s copy', async (_who, viewer) => {
    await expect(urlFor(viewer, posted, held)).resolves.toBe(
      `https://private.example/${COPY}?signed`
    );
  });

  it('answers the poster when that part is asked for', async () => {
    await expect(urlFor(author, posted, held, 'poster')).resolves.toBe(
      `https://private.example/${POSTER}?signed`
    );
  });

  it.each([
    ['another member', other],
    ['a guest', null],
  ])('answers %s nothing for a held message', async (_who, viewer) => {
    await expect(urlFor(viewer, posted, held)).resolves.toBeNull();
  });

  it.each([
    ['a guest', null],
    ['a member', other],
  ])('sends %s to the CDN once the message is public', async (_who, viewer) => {
    await expect(urlFor(viewer, posted, approved)).resolves.toBe(
      `https://cdn.example/media/${COPY}`
    );
  });

  it('answers nobody for a message hidden with its author', async () => {
    await expect(urlFor(moderator, posted, { ...approved, hiddenAt: new Date(0) })).resolves.toBe(
      null
    );
  });

  it('answers nothing for a draft, even to its author', async () => {
    await expect(urlFor(author, { ...posted, messageId: null }, null)).resolves.toBeNull();
    expect(findMessage).not.toHaveBeenCalled();
  });

  it.each([
    ['an attachment that does not exist', null, held],
    ['an attachment whose message is gone', posted, null],
    ['audio, which has no poster', { ...posted, posterKey: null }, held],
  ])('answers nothing for %s', async (_what, attachment, message) => {
    await expect(urlFor(moderator, attachment, message, 'poster')).resolves.toBeNull();
  });

  it('answers nothing for an attachment with no copy yet', async () => {
    await expect(urlFor(moderator, { ...posted, copyKey: null }, held)).resolves.toBeNull();
  });
});
