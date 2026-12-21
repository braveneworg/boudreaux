/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_ANN,
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
// The repository is stubbed; the rule for who may see a message is the real
// one, so a change to it reaches these cases.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return {
    canSeeBoardMessage,
    BoardMessageRepository: { create: vi.fn(), findById: vi.fn(), countByAuthorSince: vi.fn() },
  };
});
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { findListedById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({ BoardVoteRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
    publish: vi.fn(async () => undefined),
  },
}));

const NOW = BOARD_FIXTURE_NOW;
const ATTACHMENT_ID = 'c'.repeat(24);
const PREFIX = `copies/u1/${ATTACHMENT_ID}/`;
const KEYS = [`${PREFIX}copy.mp4`, `${PREFIX}card.webp`, `${PREFIX}poster.jpg`];
const BOARD_ADDRESS = `/api/board/attachments/${ATTACHMENT_ID}/file?part=copy`;

const HELD_MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, attaches: 'held' };
const EXEMPT_MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, attaches: 'freely' };
const MODERATOR: BoardViewer = { ...EXEMPT_MEMBER, isModerator: true };

const draft = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  authorId: 'u1',
  kind: 'VIDEO',
  copyKey: KEYS[0],
  cardKey: KEYS[1],
  posterKey: KEYS[2],
  reencodeStatus: 'succeeded',
});
const input = {
  topicId: 't1',
  parentId: null,
  bodyHtml: '<p>hello</p>',
  attachmentId: ATTACHMENT_ID,
};

const store = vi.mocked(attachmentStore);
const create = vi.mocked(BoardMessageRepository.create);

/** Stand in for a member within the posting limit, a listed topic, and the draft the post names. */
const ready = (stored: typeof draft | null = draft): void => {
  vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
  vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);
  vi.mocked(BoardAttachmentRepository.findById).mockResolvedValueOnce(stored);
};
const stores = (): void => {
  vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([]);
  create.mockImplementationOnce(async (data) =>
    boardMessageRecord('m9', { ...data, author: BOARD_ANN })
  );
};

describe('BoardMessageService.post, with an attachment', () => {
  it('holds what a member let attach posts, and publishes none of its files', async () => {
    ready();
    stores();

    const view = await BoardMessageService.post(HELD_MEMBER, input, NOW);

    expect([view.status, store.publish.mock.calls]).toEqual(['HELD', []]);
  });

  it.each([
    ['a moderator', MODERATOR],
    ['a member an admin exempted', EXEMPT_MEMBER],
  ])('makes what %s posts public at once', async (_who, viewer) => {
    ready();
    stores();

    const view = await BoardMessageService.post(viewer, input, NOW);

    expect(view.status).toBe('APPROVED');
  });

  it('publishes every file of a public message before the message is stored', async () => {
    ready();
    stores();

    await BoardMessageService.post(MODERATOR, input, NOW);

    expect(store.publish.mock.calls).toEqual([[KEYS]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('stores the message and makes the draft its attachment in one write', async () => {
    ready();
    stores();

    await BoardMessageService.post(MODERATOR, input, NOW);

    expect(create.mock.calls[0]?.[1]).toBe(ATTACHMENT_ID);
  });

  it.each([
    ['from the CDN when it is public', MODERATOR, `https://cdn.example/media/${KEYS[0]}`],
    ['from the board’s own address while it is held', HELD_MEMBER, BOARD_ADDRESS],
  ])('answers the message with its attachment, played %s', async (_how, viewer, url) => {
    ready();
    stores();

    const view = await BoardMessageService.post(viewer, input, NOW);

    expect(view.attachment).toMatchObject({ id: ATTACHMENT_ID, kind: 'VIDEO', url });
  });

  it('still holds an exempt member’s message that carries a link', async () => {
    ready();
    stores();

    const view = await BoardMessageService.post(
      EXEMPT_MEMBER,
      { ...input, bodyHtml: '<p>see www.example.com</p>' },
      NOW
    );

    expect([view.status, store.publish.mock.calls]).toEqual(['HELD', []]);
  });

  it('refuses an attachment on a reply', async () => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(boardMessageRecord('m1'));

    await expect(
      boardFailureOf(BoardMessageService.post(MODERATOR, { ...input, parentId: 'm1' }, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'A reply can’t carry an attachment. Start a new message in the topic.',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a member whose leave to attach was taken back since they uploaded', async () => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);

    await expect(
      boardFailureOf(BoardMessageService.post(BOARD_MEMBER_VIEWER, input, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'A moderator has to let you attach video and audio first.',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['that does not exist', null],
    ['of another member’s', { ...draft, authorId: 'u2' }],
    ['already posted with a message', { ...draft, messageId: 'm1' }],
  ])('refuses a draft %s', async (_what, stored) => {
    ready(stored);

    await expect(boardFailureOf(BoardMessageService.post(MODERATOR, input, NOW))).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'That attachment is no longer waiting. Attach the file again.',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    [
      'still processing',
      { reencodeStatus: 'processing', reencodeStartedAt: NOW, copyKey: null },
      'Wait until the attachment has finished processing.',
    ],
    [
      'that failed',
      { reencodeStatus: 'failed', reencodeError: 'unreadable', copyKey: null },
      'The attachment could not be processed. Remove it, then post.',
    ],
  ])('refuses a draft %s', async (_what, over, message) => {
    vi.useFakeTimers({ now: NOW });
    ready({ ...draft, ...over });

    await expect(boardFailureOf(BoardMessageService.post(MODERATOR, input, NOW))).resolves.toEqual({
      code: 'INVALID_INPUT',
      message,
    });
    vi.useRealTimers();
  });
});
