/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';
import { loggers } from '@/lib/utils/logger';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { isBoardMessageHeld, storeBoardMessage } from './board-attachment-posting';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { create: vi.fn(), findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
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

describe('isBoardMessageHeld', () => {
  const member: BoardViewer = { ...BOARD_MEMBER_VIEWER, attaches: 'held' };
  const exempt: BoardViewer = { ...member, attaches: 'freely' };
  const moderator: BoardViewer = { ...exempt, isModerator: true };

  it.each([
    ['a member’s message with neither a link nor an attachment', member, [false, false], false],
    ['a member’s message with a link', member, [true, false], true],
    ['a moderator’s message with a link', moderator, [true, false], false],
    ['an attachment from a member whose attachments are held', member, [false, true], true],
    ['an attachment from a member an admin exempted', exempt, [false, true], false],
    ['an exempt member’s attachment with a link beside it', exempt, [true, true], true],
    ['a moderator’s attachment with a link beside it', moderator, [true, true], false],
  ] as const)('answers for %s', (_what, viewer, [hasLink, hasAttachment], isHeld) => {
    expect(isBoardMessageHeld(viewer, hasLink, hasAttachment)).toBe(isHeld);
  });
});

describe('storeBoardMessage', () => {
  it('stores a message with no draft as it always was', async () => {
    create.mockResolvedValueOnce(stored);

    await expect(storeBoardMessage(data, null)).resolves.toBe(stored);
    expect([create.mock.calls, store.publish.mock.calls]).toEqual([[[data]], []]);
  });

  it('publishes a public message’s files before it is stored with its draft', async () => {
    create.mockResolvedValueOnce(stored);

    await storeBoardMessage(data, draft);

    expect([store.publish.mock.calls, create.mock.calls]).toEqual([[[KEYS]], [[data, 'a1']]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('stores nothing when the files could not be published', async () => {
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(storeBoardMessage(data, draft)).rejects.toThrow('S3 is down');
    expect(create).not.toHaveBeenCalled();
  });

  it('publishes nothing of a held message', async () => {
    create.mockResolvedValueOnce(stored);

    await storeBoardMessage(held, draft);

    expect(store.publish).not.toHaveBeenCalled();
  });

  it('takes the files back off the CDN when the message could not be stored', async () => {
    create.mockRejectedValueOnce(new Error('database down'));

    await expect(storeBoardMessage(data, draft)).rejects.toThrow('database down');
    expect(store.unpublish.mock.calls).toEqual([[KEYS]]);
  });

  // The message's own transaction refuses a member removed while the post
  // was on its way, after the files were published for it.
  it('takes the files back when the author was removed before the message was stored', async () => {
    const refusal = new DataError(
      'INVALID_INPUT',
      'You were removed from the message board. You can still read it.'
    );
    create.mockRejectedValueOnce(refusal);

    await expect(storeBoardMessage(data, draft)).rejects.toBe(refusal);
    expect([store.publish.mock.calls, store.unpublish.mock.calls]).toEqual([[[KEYS]], [[KEYS]]]);
  });

  it('leaves the files of a draft another request posted first', async () => {
    create.mockRejectedValueOnce(new Error('That attachment is no longer waiting.'));
    findAttachment.mockResolvedValueOnce({ ...draft, messageId: 'm9' });
    findMessage.mockResolvedValueOnce(stored);

    await expect(storeBoardMessage(data, draft)).rejects.toThrow('no longer waiting');
    expect(store.unpublish).not.toHaveBeenCalled();
  });

  it('fails with why the message was not stored, even if the files could not be taken back', async () => {
    create.mockRejectedValueOnce(new Error('database down'));
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(storeBoardMessage(data, draft)).rejects.toThrow('database down');
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking back an attachment’s files failed', { error: 'S3 is down' }],
    ]);
  });

  it('takes the files back, and logs why, when the draft cannot be read again', async () => {
    create.mockRejectedValueOnce(new Error('database down'));
    findAttachment.mockRejectedValueOnce(new Error('still down'));

    await expect(storeBoardMessage(data, draft)).rejects.toThrow('database down');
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

    await expect(storeBoardMessage(held, draft)).rejects.toThrow('database down');
    expect(store.unpublish).not.toHaveBeenCalled();
  });
});
