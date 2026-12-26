/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { ReleaseDigitalFormatFileRepository } from '@/lib/repositories/release-digital-format-file-repository';
import {
  BOARD_MEMBER_VIEWER,
  boardMessageRecord,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { boardPictureFileUrl } from './board-picture-file';
import { boardPictureViewsFor } from './board-picture-views';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findById: vi.fn(), findByMessageIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn() },
}));
vi.mock('@/lib/utils/cdn-url', () => ({
  buildCdnUrl: (key: string) => `https://cdn.example/${key}`,
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publicUrl: (key: string) => `https://cdn.example/media/${key}`,
    previewUrl: async (key: string) => `https://private.example/${key}?signed`,
  },
}));

const findPicture = vi.mocked(BoardPictureRepository.findById);
const findMessage = vi.mocked(BoardMessageRepository.findById);
const findPosted = vi.mocked(BoardPictureRepository.findByMessageIds);
const findSongs = vi.mocked(ReleaseDigitalFormatFileRepository.findPlayableByIds);

const song = {
  id: 's1',
  trackNumber: 1,
  title: 'Say Goodbye',
  duration: 200,
  s3Key: 'releases/r1/01.mp3',
  fileName: '01.mp3',
  mimeType: 'audio/mpeg',
  format: {
    formatType: 'MP3_320KBPS',
    releaseId: 'r1',
    release: { id: 'r1', title: 'One', coverArt: '', publishedAt: new Date(), artistReleases: [] },
  },
};

describe('boardPictureViewsFor', () => {
  it('gives each message its own pictures, with the song each plays', async () => {
    findPosted.mockResolvedValueOnce([
      boardPictureRecord('p1', { messageId: 'm1', songFileId: 's1' }),
      boardPictureRecord('p2', { messageId: 'm2', songFileId: 'gone' }),
      boardPictureRecord('p3', { messageId: 'm2', copyKey: null }),
    ]);
    findSongs.mockResolvedValueOnce([song as never]);

    const views = await boardPictureViewsFor([boardMessageRecord('m1'), boardMessageRecord('m2')]);

    expect(views.get('m1')?.map(({ id, song: plays }) => [id, plays])).toEqual([
      [
        'p1',
        {
          id: 's1',
          title: 'Say Goodbye',
          artistName: null,
          url: 'https://cdn.example/releases/r1/01.mp3',
        },
      ],
    ]);
    expect(views.get('m2')?.map(({ id, song: plays }) => [id, plays])).toEqual([['p2', null]]);
  });

  it('asks for no song when no picture has one', async () => {
    findPosted.mockResolvedValueOnce([boardPictureRecord('p1', { messageId: 'm1' })]);

    await boardPictureViewsFor([boardMessageRecord('m1')]);

    expect(findSongs).not.toHaveBeenCalled();
  });
});

describe('boardPictureFileUrl', () => {
  const author = BOARD_MEMBER_VIEWER;
  const reader = { ...BOARD_MEMBER_VIEWER, id: 'u9' };
  const moderator = { ...reader, isModerator: true };
  const SIGNED = 'https://private.example/copies/u1/p1/copy.jpg?signed';

  it.each([
    ['its author', author, SIGNED],
    ['another member', reader, null],
    ['a moderator', moderator, null],
    ['a guest', null, null],
  ])('answers %s for a picture that is not posted', async (_who, viewer, expected) => {
    findPicture.mockResolvedValueOnce(boardPictureRecord('p1'));

    await expect(boardPictureFileUrl(viewer, 'p1', 'copy')).resolves.toBe(expected);
  });

  it.each([
    ['its author', author, SIGNED],
    ['a moderator', moderator, SIGNED],
    ['another member', reader, null],
    ['a guest', null, null],
  ])('answers %s for a picture in a held message', async (_who, viewer, expected) => {
    findPicture.mockResolvedValueOnce(boardPictureRecord('p1', { messageId: 'm1' }));
    findMessage.mockResolvedValueOnce(boardMessageRecord('m1', { authorId: 'u1', status: 'HELD' }));

    await expect(boardPictureFileUrl(viewer, 'p1', 'copy')).resolves.toBe(expected);
  });

  it('sends anyone to the CDN for a picture in a public message', async () => {
    findPicture.mockResolvedValueOnce(boardPictureRecord('p1', { messageId: 'm1' }));
    findMessage.mockResolvedValueOnce(boardMessageRecord('m1'));

    await expect(boardPictureFileUrl(null, 'p1', 'card')).resolves.toBe(
      'https://cdn.example/media/copies/u1/p1/card.webp'
    );
  });

  it('answers the full copy for a picture that has no narrower one', async () => {
    findPicture.mockResolvedValueOnce(boardPictureRecord('p1', { cardKey: null }));

    await expect(boardPictureFileUrl(author, 'p1', 'card')).resolves.toBe(SIGNED);
  });

  it('answers nothing for an id that names no picture', async () => {
    findPicture.mockResolvedValueOnce(null);

    await expect(boardPictureFileUrl(author, 'p1', 'copy')).resolves.toBeNull();
  });
});
