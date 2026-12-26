/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import {
  boardAttachmentRecord,
  boardMessageRecord,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

// What the attachment files module does with a message's pictures
// (ADR-0039). The rule is an attachment's, whose own specs are beside this.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { create: vi.fn(), findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findById: vi.fn(),
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: {
    findById: vi.fn(),
    findByMessageIds: vi.fn(),
    findApprovedByAuthor: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    deletePrivate: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const one = boardPictureRecord('p1', { alt: 'The van' });
const two = boardPictureRecord('p2');
const keysOf = (id: string): string[] => [`copies/u1/${id}/copy.jpg`, `copies/u1/${id}/card.webp`];
const data: CreateBoardMessageData = {
  topicId: 't1',
  authorId: 'u1',
  parentId: null,
  bodyHtml: '<figure data-picture="p1" data-wrap="left"></figure>',
  bodyText: '',
  hasLink: false,
  status: 'APPROVED',
};
const stored = boardMessageRecord('m9');
const storedHeld = boardMessageRecord('m9', { status: 'HELD' });

const create = vi.mocked(BoardMessageRepository.create);
const pictures = vi.mocked(BoardPictureRepository);
const store = vi.mocked(attachmentStore);

beforeEach(() => {
  pictures.findById.mockReset().mockResolvedValue(null);
  pictures.findByMessageIds.mockReset().mockResolvedValue([one, two]);
  vi.mocked(BoardMessageRepository.findById).mockReset().mockResolvedValue(null);
});

describe('BoardAttachmentFiles.messagePosted, pictures', () => {
  it('has every picture on the CDN before a public message is stored with them', async () => {
    create.mockResolvedValueOnce(stored);

    const posted = await BoardAttachmentFiles.messagePosted(data, {
      attachment: null,
      pictures: [one, two],
    });

    expect(store.publish.mock.calls).toEqual([[keysOf('p1')], [keysOf('p2')]]);
    expect(create.mock.calls).toEqual([
      [
        data,
        null,
        [
          { pictureId: 'p1', alt: 'The van', songFileId: null },
          { pictureId: 'p2', alt: '', songFileId: null },
        ],
      ],
    ]);
    expect(store.publish.mock.invocationCallOrder.at(-1)).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? 0
    );
    expect(posted.pictures[0]).toEqual({
      id: 'p1',
      alt: 'The van',
      url: 'https://cdn.example/media/copies/u1/p1/copy.jpg',
      cardUrl: 'https://cdn.example/media/copies/u1/p1/card.webp',
      width: 1200,
      height: 800,
      song: null,
    });
  });

  it('publishes no picture of a held message, and shows each from its board address', async () => {
    create.mockResolvedValueOnce(storedHeld);

    const posted = await BoardAttachmentFiles.messagePosted(
      { ...data, status: 'HELD' },
      {
        attachment: null,
        pictures: [one],
      }
    );

    expect(store.publish).not.toHaveBeenCalled();
    expect(posted.pictures.map(({ url, cardUrl }) => [url, cardUrl])).toEqual([
      ['/api/board/pictures/p1/file?part=copy', '/api/board/pictures/p1/file?part=card'],
    ]);
  });

  it('takes back only the pictures no public message holds when the message was not stored', async () => {
    create.mockRejectedValueOnce(new Error('taken'));
    pictures.findById.mockImplementation(async (id) =>
      id === 'p1' ? { ...one, messageId: 'm1' } : two
    );
    vi.mocked(BoardMessageRepository.findById).mockResolvedValue(boardMessageRecord('m1'));

    await expect(
      BoardAttachmentFiles.messagePosted(data, { attachment: null, pictures: [one, two] })
    ).rejects.toThrow('taken');

    expect(store.unpublish.mock.calls).toEqual([[keysOf('p2')]]);
  });
});

describe('BoardAttachmentFiles, a decision on a message with pictures', () => {
  it('publishes the pictures with the attachment before the approval is written', async () => {
    const attachment = boardAttachmentRecord({ id: 'a1', copyKey: 'copies/u1/a1/copy.mp3' });
    vi.mocked(BoardAttachmentRepository.findByMessageIds).mockResolvedValueOnce([attachment]);
    const approve = vi.fn(async () => stored);

    const decided = await BoardAttachmentFiles.messageApproved('m9', approve);

    expect(store.publish.mock.calls).toEqual([
      [['copies/u1/a1/copy.mp3']],
      [keysOf('p1')],
      [keysOf('p2')],
    ]);
    expect([decided.attachment?.id, decided.pictures.map(({ id }) => id)]).toEqual([
      'a1',
      ['p1', 'p2'],
    ]);
  });

  it('deletes each picture with its files once a removal is written', async () => {
    const decided = await BoardAttachmentFiles.messageRemoved('m9', async () => storedHeld);

    expect(pictures.remove.mock.calls).toEqual([['p1'], ['p2']]);
    expect(store.deletePrivate.mock.calls).toEqual([
      [[...keysOf('p1'), 'uploads/u1/p1']],
      [[...keysOf('p2'), 'uploads/u1/p2']],
    ]);
    expect(decided.pictures).toEqual([]);
  });

  it('keeps the pictures of a message someone else decided first', async () => {
    await BoardAttachmentFiles.messageRemoved('m9', async () => null);

    expect(pictures.remove).not.toHaveBeenCalled();
  });
});

describe('BoardAttachmentFiles, a removed member’s pictures', () => {
  beforeEach(() => {
    pictures.findApprovedByAuthor.mockReset().mockResolvedValue([one]);
  });

  it('takes them off the CDN when the member is removed', async () => {
    await BoardAttachmentFiles.memberRemoved('u1', async () => undefined);

    expect(store.unpublish.mock.calls).toEqual([[keysOf('p1')]]);
  });

  it('puts them back before the member is let back', async () => {
    await BoardAttachmentFiles.memberLetBack('u1', async () => undefined);

    expect(store.publish.mock.calls).toEqual([[keysOf('p1')]]);
  });
});
