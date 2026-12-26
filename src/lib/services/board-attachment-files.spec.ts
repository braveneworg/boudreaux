/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

// A message posted with the draft its author attached. The module's other
// specs are `board-attachment-files-{approved,removed,members}.spec.ts` and
// `board-attachment-views.spec.ts`. The repositories, the file store and
// the logger are stood in for, and nothing of the board's own.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { create: vi.fn(), findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const KEYS = ['copies/u1/a1/copy.mp4', 'copies/u1/a1/poster.jpg'];
const draft = boardAttachmentRecord({
  id: 'a1',
  kind: 'VIDEO',
  copyKey: KEYS[0],
  posterKey: KEYS[1],
  reencodeStatus: 'succeeded',
});
const data: CreateBoardMessageData = {
  topicId: 't1',
  authorId: 'u1',
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'APPROVED',
};
const held: CreateBoardMessageData = { ...data, status: 'HELD' };
const stored = boardMessageRecord('m9');
const storedHeld = boardMessageRecord('m9', { status: 'HELD' });
/** The draft once a message claimed it. */
const claimed = { ...draft, messageId: 'm9' };

const create = vi.mocked(BoardMessageRepository.create);
const findMessage = vi.mocked(BoardMessageRepository.findById);
const findAttachment = vi.mocked(BoardAttachmentRepository.findById);
const store = vi.mocked(attachmentStore);
const logged = vi.mocked(loggers.board.error);

beforeEach(() => {
  // As stored after a post that failed: still the member's draft.
  findAttachment.mockReset().mockResolvedValue(draft);
  findMessage.mockReset();
});

describe('BoardAttachmentFiles.messagePosted', () => {
  it('stores a message with no draft as it always was', async () => {
    create.mockResolvedValueOnce(stored);

    const posted = await BoardAttachmentFiles.messagePosted(data, null);

    expect(posted.message).toBe(stored);
    expect([posted.attachment, create.mock.calls, store.publish.mock.calls]).toEqual([
      null,
      [[data, null, []]],
      [],
    ]);
  });

  it('publishes a public message’s files before it is stored with its draft', async () => {
    create.mockResolvedValueOnce(stored);

    await BoardAttachmentFiles.messagePosted(data, draft);

    expect([store.publish.mock.calls, create.mock.calls]).toEqual([[[KEYS]], [[data, 'a1', []]]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('answers what was stored, with the attachment played from the CDN, and takes nothing back', async () => {
    create.mockResolvedValueOnce(stored);

    const posted = await BoardAttachmentFiles.messagePosted(data, draft);

    expect(posted.message).toBe(stored);
    expect([posted.attachment, store.unpublish.mock.calls]).toEqual([
      {
        id: 'a1',
        kind: 'VIDEO',
        url: `https://cdn.example/media/${KEYS[0]}`,
        posterUrl: `https://cdn.example/media/${KEYS[1]}`,
        durationSeconds: null,
      },
      [],
    ]);
  });

  // The write stores the status it is given and refuses a removed author, so
  // this is not reached today. The rule is the approval's, applied here too.
  it('takes the files back when what was stored is not public after all', async () => {
    create.mockResolvedValueOnce(storedHeld);

    const posted = await BoardAttachmentFiles.messagePosted(data, draft);

    expect([store.unpublish.mock.calls, posted.attachment?.url]).toEqual([
      [[KEYS]],
      '/api/board/attachments/a1/file?part=copy',
    ]);
  });

  it('stores nothing when the files could not be published', async () => {
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow('S3 is down');
    expect(create).not.toHaveBeenCalled();
  });

  it('publishes nothing of a held message, and plays its attachment from the board address', async () => {
    create.mockResolvedValueOnce(storedHeld);

    const posted = await BoardAttachmentFiles.messagePosted(held, draft);

    expect([store.publish.mock.calls, create.mock.calls, posted.attachment?.url]).toEqual([
      [],
      [[held, 'a1', []]],
      '/api/board/attachments/a1/file?part=copy',
    ]);
  });

  // What the take-back reads afresh once the message could not be stored.
  // The message is read only for a draft that is on one.
  it.each([
    ['is still a draft', draft],
    ['is gone', null],
  ])(
    'takes the files back off the CDN when the message could not be stored and the draft %s',
    async (_what, row) => {
      create.mockRejectedValueOnce(new Error('database down'));
      findAttachment.mockResolvedValueOnce(row);

      await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow(
        'database down'
      );
      expect([store.unpublish.mock.calls, findMessage.mock.calls]).toEqual([[[KEYS]], []]);
    }
  );

  it.each([
    ['that is gone', null],
    ['that is held', storedHeld],
    ['that is hidden', { ...stored, hiddenAt: new Date(0) }],
  ])(
    'takes the files back when the message could not be stored and the draft is on one %s',
    async (_what, message) => {
      create.mockRejectedValueOnce(new Error('database down'));
      findAttachment.mockResolvedValueOnce(claimed);
      findMessage.mockResolvedValueOnce(message);

      await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow(
        'database down'
      );
      expect(store.unpublish.mock.calls).toEqual([[KEYS]]);
    }
  );

  // The message's own transaction refuses a member removed while the post
  // was on its way, after the files were published for it.
  it('takes the files back when the author was removed before the message was stored', async () => {
    const refusal = new DataError(
      'INVALID_INPUT',
      'You were removed from the message board. You can still read it.'
    );
    create.mockRejectedValueOnce(refusal);

    await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toBe(refusal);
    expect([store.publish.mock.calls, store.unpublish.mock.calls]).toEqual([[[KEYS]], [[KEYS]]]);
  });

  it('leaves the files of a draft another request posted first', async () => {
    create.mockRejectedValueOnce(new Error('That attachment is no longer waiting.'));
    findAttachment.mockResolvedValueOnce(claimed);
    findMessage.mockResolvedValueOnce(stored);

    await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow(
      'no longer waiting'
    );
    expect([store.unpublish.mock.calls, logged.mock.calls]).toEqual([[], []]);
    expect([findAttachment.mock.calls, findMessage.mock.calls]).toEqual([[['a1']], [['m9']]]);
  });

  it('fails with why the message was not stored, even if the files could not be taken back', async () => {
    create.mockRejectedValueOnce(new Error('database down'));
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow('database down');
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking back an attachment’s files failed', { error: 'S3 is down' }],
    ]);
  });

  it('takes the files back, and logs why, when the draft cannot be read again', async () => {
    create.mockRejectedValueOnce(new Error('database down'));
    findAttachment.mockRejectedValueOnce(new Error('still down'));

    await expect(BoardAttachmentFiles.messagePosted(data, draft)).rejects.toThrow('database down');
    expect([store.unpublish.mock.calls, logged.mock.calls]).toEqual([
      [[KEYS]],
      [
        [
          '[board attachments] reading whether an attachment’s message is public failed',
          { error: 'still down' },
        ],
      ],
    ]);
  });

  it('has nothing to take back for a held message that could not be stored', async () => {
    create.mockRejectedValueOnce(new Error('database down'));

    await expect(BoardAttachmentFiles.messagePosted(held, draft)).rejects.toThrow('database down');
    expect([store.unpublish.mock.calls, findAttachment.mock.calls]).toEqual([[], []]);
  });
});
