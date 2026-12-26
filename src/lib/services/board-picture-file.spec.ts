/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardMessageRecord,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { boardPictureFileUrl } from './board-picture-file';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findById: vi.fn() },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
    previewUrl: vi.fn(async (key: string) => `https://private.example/${key}?signed`),
  },
}));

const ID = 'c'.repeat(24);
const COPY = 'copies/u2/p1/copy.jpg';
const CARD = 'copies/u2/p1/card.webp';

const author: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: 'u2' };
const other: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: 'u3' };
const moderator: BoardViewer = { ...other, isModerator: true };

const posted = boardPictureRecord(ID, {
  authorId: 'u2',
  messageId: 'm1',
  copyKey: COPY,
  cardKey: CARD,
});
const waiting = { ...posted, messageId: null };
const held = boardMessageRecord('m1', { authorId: 'u2', status: 'HELD' });
const removed = boardMessageRecord('m1', { authorId: 'u2', status: 'REMOVED' });
const approved = boardMessageRecord('m1', { authorId: 'u2' });

const findPicture = vi.mocked(BoardPictureRepository.findById);
const findMessage = vi.mocked(BoardMessageRepository.findById);

const urlFor = (
  viewer: BoardViewer | null,
  picture: typeof posted | null,
  message: typeof held | null = null,
  part: 'copy' | 'card' = 'copy'
): Promise<string | null> => {
  findPicture.mockResolvedValue(picture);
  findMessage.mockResolvedValue(message);

  return boardPictureFileUrl(viewer, ID, part);
};

beforeEach(() => {
  findPicture.mockReset();
  findMessage.mockReset();
});

describe('boardPictureFileUrl', () => {
  it.each([
    ['its author', author],
    ['a moderator', moderator],
  ])('answers %s a short-lived link to a held message’s picture', async (_who, viewer) => {
    await expect(urlFor(viewer, posted, held)).resolves.toBe(
      `https://private.example/${COPY}?signed`
    );
  });

  it.each([
    ['another member', other, held],
    ['a guest', null, held],
    ['another member, once it was not approved,', other, removed],
  ])('answers %s nothing for a message that is not public', async (_who, viewer, message) => {
    await expect(urlFor(viewer, posted, message)).resolves.toBeNull();
  });

  it('sends a guest to the CDN once the message is public', async () => {
    await expect(urlFor(null, posted, approved)).resolves.toBe(`https://cdn.example/media/${COPY}`);
  });

  it('answers nobody for a message hidden with its author', async () => {
    await expect(urlFor(moderator, posted, { ...approved, hiddenAt: new Date(0) })).resolves.toBe(
      null
    );
  });

  it('answers nothing when the message is gone', async () => {
    await expect(urlFor(author, posted, null)).resolves.toBeNull();
  });

  it('answers the author alone for a picture that was not posted', async () => {
    await expect(urlFor(author, waiting)).resolves.toBe(`https://private.example/${COPY}?signed`);
    await expect(urlFor(other, waiting)).resolves.toBeNull();
    await expect(urlFor(moderator, waiting)).resolves.toBeNull();
    await expect(urlFor(null, waiting)).resolves.toBeNull();
  });

  it.each([
    ['the card', posted, CARD],
    ['the copy, when it has no card', { ...posted, cardKey: null }, COPY],
  ])('answers %s when the card is asked for', async (_what, picture, key) => {
    await expect(urlFor(author, picture, held, 'card')).resolves.toBe(
      `https://private.example/${key}?signed`
    );
  });

  it.each([
    ['a picture that does not exist', null],
    ['one with no copy yet', { ...posted, copyKey: null }],
  ])('answers nothing for %s', async (_what, picture) => {
    await expect(urlFor(moderator, picture, held)).resolves.toBeNull();
  });
});
