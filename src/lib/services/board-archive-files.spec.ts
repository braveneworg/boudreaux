/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NOTHING_HIDES_IT } from '@/lib/board/board-see-message';
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { ArchivableMessage } from '@/lib/types/domain/board-archive';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardPictureRecord } from '@/test-utils/board-record-fixtures';

import { BoardArchiveFiles } from './board-archive-files';

// Where the files of an archived message are. The repositories, the file
// store and the logger are stood in for, and nothing of the board's own.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({ loggers: { board: { error: vi.fn() } } }));
vi.mock('@/lib/repositories/board-archive-repository', () => ({
  BoardArchiveRepository: { findApprovedIn: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findByMessageIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publish: vi.fn(), unpublish: vi.fn(), deletePrivate: vi.fn() },
}));

const AT = new Date('2026-12-26T09:00:00.000Z');
const TOPIC = { kind: 'topic', id: 't1' } as const;
const THREAD = { kind: 'message', id: 'm1' } as const;

const message = (id: string, over: Partial<ArchivableMessage> = {}): ArchivableMessage => ({
  id,
  authorId: 'u1',
  status: 'APPROVED',
  ...NOTHING_HIDES_IT,
  ...over,
});

const song = boardAttachmentRecord({ id: 'a1', messageId: 'm1', copyKey: 'copies/a1/copy.mp3' });
const photo = boardPictureRecord('p2', { messageId: 'm2' });
const SONG_KEYS = ['copies/a1/copy.mp3'];
const PHOTO_KEYS = ['copies/u1/p2/copy.jpg', 'copies/u1/p2/card.webp'];

const inTarget = vi.mocked(BoardArchiveRepository.findApprovedIn);
const store = vi.mocked(attachmentStore);
const logged = vi.mocked(loggers.board.error);
const done = async (): Promise<boolean> => true;
const failing = async (): Promise<boolean> => Promise.reject(new Error('database down'));

beforeEach(() => {
  inTarget.mockReset();
  for (const act of [store.publish, store.unpublish, store.deletePrivate]) {
    act.mockReset().mockResolvedValue(undefined);
  }
  vi.mocked(BoardAttachmentRepository.findByMessageIds).mockImplementation(async (ids) =>
    [song].filter(({ messageId }) => ids.includes(messageId ?? ''))
  );
  vi.mocked(BoardPictureRepository.findByMessageIds).mockImplementation(async (ids) =>
    [photo].filter(({ messageId }) => ids.includes(messageId ?? ''))
  );
});

describe('BoardArchiveFiles.archived', () => {
  it('takes the files of what is hidden now off the CDN, once it is archived', async () => {
    const archive = vi.fn(done);
    inTarget.mockResolvedValueOnce([
      message('m1', { archivedAt: AT }),
      message('m2', { threadArchivedAt: AT }),
    ]);

    await expect(BoardArchiveFiles.archived(THREAD, archive)).resolves.toBe(true);

    expect([inTarget.mock.calls, store.unpublish.mock.calls]).toEqual([
      [[THREAD]],
      [[[...SONG_KEYS, ...PHOTO_KEYS]]],
    ]);
    expect(archive.mock.invocationCallOrder[0]).toBeLessThan(
      inTarget.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('leaves the files of a message another moderator restored meanwhile', async () => {
    inTarget.mockResolvedValueOnce([message('m1'), message('m2', { archivedAt: AT })]);

    await BoardArchiveFiles.archived(TOPIC, done);

    expect(store.unpublish.mock.calls).toEqual([[PHOTO_KEYS]]);
  });

  it('takes nothing off when the archiving failed, and fails with why', async () => {
    await expect(BoardArchiveFiles.archived(TOPIC, failing)).rejects.toThrow('database down');
    expect(inTarget).not.toHaveBeenCalled();
  });

  it('never fails the archiving it follows, and logs why', async () => {
    inTarget.mockResolvedValueOnce([message('m1', { archivedAt: AT })]);
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardArchiveFiles.archived(THREAD, done)).resolves.toBe(true);
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking archived files off the CDN failed', { error: 'S3 is down' }],
    ]);
  });
});

describe('BoardArchiveFiles.deleted', () => {
  it('deletes every file and upload of what was deleted, the public ones first', async () => {
    const media = { attachments: [song], pictures: [photo] };

    await expect(BoardArchiveFiles.deleted(async () => media)).resolves.toBe(true);

    const files = [...SONG_KEYS, ...PHOTO_KEYS];
    expect([store.unpublish.mock.calls, store.deletePrivate.mock.calls]).toEqual([
      [[files]],
      [[[...files, song.uploadKey, photo.uploadKey]]],
    ]);
  });

  it('deletes no file when there was nothing to delete', async () => {
    await expect(BoardArchiveFiles.deleted(async () => null)).resolves.toBe(false);
    expect([store.unpublish.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });

  it('still deletes the private files when the public ones could not be, and logs why', async () => {
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(
      BoardArchiveFiles.deleted(async () => ({ attachments: [song], pictures: [] }))
    ).resolves.toBe(true);

    expect(store.deletePrivate.mock.calls).toEqual([[[...SONG_KEYS, song.uploadKey]]]);
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking deleted files off the CDN failed', { error: 'S3 is down' }],
    ]);
  });
});

describe('BoardArchiveFiles.restored', () => {
  it.each([
    [
      'a thread',
      THREAD,
      [message('m1', { archivedAt: AT }), message('m2', { threadArchivedAt: AT })],
    ],
    [
      'a topic',
      TOPIC,
      [message('m1', { topicArchivedAt: AT }), message('m2', { topicArchivedAt: AT })],
    ],
  ])('puts the files of %s on the CDN before it shows again', async (_what, target, archived) => {
    const restore = vi.fn(done);
    inTarget.mockResolvedValueOnce(archived).mockResolvedValueOnce([message('m1'), message('m2')]);

    await expect(BoardArchiveFiles.restored(target, restore)).resolves.toBe(true);

    expect([store.publish.mock.calls, store.unpublish.mock.calls]).toEqual([
      [[[...SONG_KEYS, ...PHOTO_KEYS]]],
      [[[]]],
    ]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      restore.mock.invocationCallOrder[0] ?? 0
    );
  });

  it.each([
    ['archived by itself too', { archivedAt: AT }],
    ['of a removed member', { hiddenAt: AT }],
  ])('publishes nothing of a message %s when its topic is restored', async (_what, hidden) => {
    const stays = message('m2', { ...hidden, topicArchivedAt: AT });
    inTarget
      .mockResolvedValueOnce([message('m1', { topicArchivedAt: AT }), stays])
      .mockResolvedValueOnce([message('m1')]);

    await BoardArchiveFiles.restored(TOPIC, done);

    expect(store.publish.mock.calls).toEqual([[SONG_KEYS]]);
  });

  it('publishes nothing of a thread whose topic is still archived', async () => {
    const both = message('m1', { archivedAt: AT, topicArchivedAt: AT });
    inTarget.mockResolvedValue([both]);

    await BoardArchiveFiles.restored(THREAD, done);

    expect(store.publish.mock.calls).toEqual([[[]]]);
  });

  it('restores nothing when the files could not be put back', async () => {
    const restore = vi.fn(done);
    inTarget.mockResolvedValueOnce([message('m1', { archivedAt: AT })]);
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardArchiveFiles.restored(THREAD, restore)).rejects.toThrow('S3 is down');
    expect(restore).not.toHaveBeenCalled();
  });

  it('takes the files off again when restoring failed, and fails with why', async () => {
    inTarget.mockResolvedValue([message('m1', { archivedAt: AT })]);

    await expect(BoardArchiveFiles.restored(THREAD, failing)).rejects.toThrow('database down');
    expect(store.unpublish.mock.calls).toEqual([[SONG_KEYS]]);
  });

  it.each([
    ['keeps the files of what it restored', done, []],
    ['takes off what it published when restoring failed', failing, [[SONG_KEYS]]],
  ])('%s when what is stored cannot be read again', async (_what, restore, takenOff) => {
    inTarget
      .mockResolvedValueOnce([message('m1', { archivedAt: AT })])
      .mockRejectedValueOnce(new Error('down'));

    await BoardArchiveFiles.restored(THREAD, restore).catch(() => undefined);

    expect(store.unpublish.mock.calls).toEqual(takenOff);
  });
});
