/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardPictureRecord } from '@/test-utils/board-record-fixtures';

import { boardPictureReencodeJob } from './board-picture-reencode-job';

// What a picture's re-encode decides for itself. What it shares with an
// attachment's is pinned in `board-reencode-job.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findById: vi.fn(), recordReencoded: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { bucket: vi.fn(() => 'private-bucket'), deletePrivate: vi.fn() },
}));

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const PREFIX = `copies/${AUTHOR_ID}/${ID}/`;
const written = {
  copyKey: `${PREFIX}copy.jpg`,
  cardKey: `${PREFIX}card.webp`,
  copyBytes: 4096,
  width: 1200,
  height: 800,
};
const image = { ...written, kind: 'IMAGE' as const, posterKey: null, durationSeconds: null };

const repository = vi.mocked(BoardPictureRepository);

describe('boardPictureReencodeJob', () => {
  it('is a kind of its own, answered on the picture’s own routes', () => {
    expect([
      boardPictureReencodeJob.kind,
      boardPictureReencodeJob.callbackPath(ID),
      boardPictureReencodeJob.progress?.path(ID),
    ]).toEqual([
      'board-picture-reencode',
      `/api/board/pictures/${ID}/reencode/callback`,
      `/api/board/pictures/${ID}/reencode/progress`,
    ]);
  });

  it('asks for an image, written under its author', async () => {
    repository.findById.mockResolvedValueOnce(boardPictureRecord(ID, { authorId: AUTHOR_ID }));

    await expect(boardPictureReencodeJob.prepare(ID, undefined)).resolves.toMatchObject({
      ok: true,
      request: { attachmentId: ID, kind: 'IMAGE', copyPrefix: PREFIX },
    });
  });

  it('stores the files and the size the re-encode wrote', async () => {
    await boardPictureReencodeJob.persist(ID, image, { authorId: AUTHOR_ID });

    expect(repository.recordReencoded.mock.calls).toEqual([[ID, written]]);
  });

  it('refuses a file that turned out to be a video, and deletes what was written of it', async () => {
    await expect(
      boardPictureReencodeJob.persist(ID, { ...image, kind: 'VIDEO' }, { authorId: AUTHOR_ID })
    ).rejects.toThrow('unsupported');

    expect(vi.mocked(attachmentStore.deletePrivate).mock.calls).toEqual([
      [[written.copyKey, written.cardKey]],
    ]);
    expect(repository.recordReencoded).not.toHaveBeenCalled();
  });

  it('refuses a result that names a file outside its picture', async () => {
    const elsewhere = { ...image, copyKey: `copies/${AUTHOR_ID}/${'c'.repeat(24)}/copy.jpg` };

    await expect(
      boardPictureReencodeJob.persist(ID, elsewhere, { authorId: AUTHOR_ID })
    ).rejects.toThrow('named a file outside');
  });
});
