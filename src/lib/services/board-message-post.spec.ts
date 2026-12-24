/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';
import {
  BOARD_ANN,
  BOARD_BOB,
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';

vi.mock('server-only', () => ({}));
// The repository is stubbed; the rule for who may see a message is the real
// one, so a change to it reaches these cases.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return {
    canSeeBoardMessage,
    BoardMessageRepository: {
      create: vi.fn(),
      findById: vi.fn(),
      findPage: vi.fn(),
      findReplies: vi.fn(),
      countByAuthorSince: vi.fn(),
      search: vi.fn(),
    },
  };
});
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { findListedById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { cast: vi.fn(), findByUser: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn(), findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));

const NOW = BOARD_FIXTURE_NOW;
const MINUTE_AGO = new Date('2026-12-17T11:59:00.000Z');
const ann = BOARD_ANN;
const bob = BOARD_BOB;
const viewer = BOARD_MEMBER_VIEWER;
const message = boardMessageRecord;
const failureOf = boardFailureOf;

describe('BoardMessageService.post', () => {
  const input = { topicId: 't1', parentId: null, bodyHtml: '<p>hello</p>', attachmentId: null };

  const ready = (): void => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([]);
  };
  const stores = (): void => {
    vi.mocked(BoardMessageRepository.create).mockImplementationOnce(async (data) =>
      message('m9', { ...data, author: ann })
    );
  };
  const storedData = (): unknown => vi.mocked(BoardMessageRepository.create).mock.calls[0]?.[0];

  it('stores a sanitized message that is public at once', async () => {
    ready();
    stores();

    const view = await BoardMessageService.post(
      viewer,
      { ...input, bodyHtml: '<p>hello <script>x()</script><b>there</b></p>' },
      NOW
    );

    expect(storedData()).toEqual({
      topicId: 't1',
      authorId: 'u1',
      parentId: null,
      bodyHtml: '<p>hello <strong>there</strong></p>',
      bodyText: 'hello there',
      hasLink: false,
      status: 'APPROVED',
    });
    expect(view).toMatchObject({ id: 'm9', status: 'APPROVED', myVote: 0 });
    expect(vi.mocked(BoardMessageRepository.countByAuthorSince).mock.calls).toEqual([
      ['u1', MINUTE_AGO],
    ]);
  });

  it.each([
    ['a link', '<p><a href="https://example.com">here</a></p>'],
    ['an address typed as text', '<p>see www.example.com</p>'],
  ])('holds a message with %s for a moderator', async (_name, bodyHtml) => {
    ready();
    stores();

    await BoardMessageService.post(viewer, { ...input, bodyHtml }, NOW);

    expect(storedData()).toMatchObject({ hasLink: true, status: 'HELD' });
  });

  it('does not hold a moderator’s own message', async () => {
    ready();
    stores();

    await BoardMessageService.post(
      { ...viewer, isModerator: true },
      { ...input, bodyHtml: '<p>see https://example.com</p>' },
      NOW
    );

    expect(storedData()).toMatchObject({ hasLink: true, status: 'APPROVED' });
  });

  it('sets a mention of a username that exists in bold, the sender’s own included', async () => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);
    vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([bob, ann]);
    stores();

    await BoardMessageService.post(
      viewer,
      { ...input, bodyHtml: '<p>@Bob and @nobody and @ann</p>' },
      NOW
    );

    expect(storedData()).toMatchObject({
      bodyHtml:
        '<p><strong data-mention="bob">@Bob</strong> and @nobody and <strong data-mention="ann">@ann</strong></p>',
    });
    expect(vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mock.calls).toEqual([
      [['bob', 'nobody', 'ann']],
    ]);
  });

  it.each([
    ['nothing but markup', '<p> </p><p><br /></p>', 'Write a message first.'],
    ['more than the limit', `<p>${'x'.repeat(4001)}</p>`, 'Keep a message to 4,000 characters.'],
  ])('refuses %s, on the message field', async (_name, bodyHtml, expected) => {
    ready();

    await expect(
      failureOf(BoardMessageService.post(viewer, { ...input, bodyHtml }, NOW))
    ).resolves.toEqual({ code: 'INVALID_INPUT', message: expected, field: 'bodyHtml' });
    expect(BoardMessageRepository.create).not.toHaveBeenCalled();
  });

  it('refuses the eleventh message in a minute', async () => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(10);

    await expect(failureOf(BoardMessageService.post(viewer, input, NOW))).resolves.toEqual({
      code: 'LIMIT_EXCEEDED',
      message: 'You are posting very fast. Wait a minute, then try again.',
    });
  });

  it('refuses a topic the list no longer shows', async () => {
    vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce(null);

    await expect(failureOf(BoardMessageService.post(viewer, input, NOW))).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'That topic is no longer here.',
    });
  });

  it('refuses a member who may not take part', async () => {
    await expect(
      failureOf(BoardMessageService.post({ ...viewer, username: null }, input, NOW))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(BoardMessageRepository.countByAuthorSince).not.toHaveBeenCalled();
  });

  // The viewer in hand can be from before a removal. The message's own
  // transaction then refuses, in words that must reach the member as written.
  it('passes on what the message’s own transaction refused a removed member with', async () => {
    const refusal = new DataError(
      'INVALID_INPUT',
      'You were removed from the message board. You can still read it.'
    );
    ready();
    vi.mocked(BoardMessageRepository.create).mockRejectedValueOnce(refusal);

    await expect(BoardMessageService.post(viewer, input, NOW)).rejects.toBe(refusal);
  });

  describe('a reply', () => {
    const reply = { ...input, parentId: 'm1' };
    const under = (parent: BoardMessageWithAuthorRecord | null): void => {
      vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValueOnce(0);
      vi.mocked(BoardTopicRepository.findListedById).mockResolvedValueOnce({ id: 't1' } as never);
      vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(parent);
    };

    it('is stored under a public message of the same topic', async () => {
      under(message('m1'));
      vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValueOnce([]);
      stores();

      await BoardMessageService.post(viewer, reply, NOW);

      expect(storedData()).toMatchObject({ parentId: 'm1', topicId: 't1' });
    });

    it.each([
      ['a message that does not exist', null],
      ['a message of another topic', message('m1', { topicId: 't2' })],
      ['a message that is itself a reply', message('m1', { parentId: 'm0' })],
      ['a message awaiting approval', message('m1', { status: 'HELD' })],
      ['a hidden message', message('m1', { hiddenAt: NOW })],
    ])('is refused under %s', async (_name, parent) => {
      under(parent);

      await expect(failureOf(BoardMessageService.post(viewer, reply, NOW))).resolves.toEqual({
        code: 'NOT_FOUND',
        message: 'That message can’t be replied to.',
      });
    });

    it('is refused once a thread is full', async () => {
      under(message('m1', { replyCount: 100 }));

      await expect(failureOf(BoardMessageService.post(viewer, reply, NOW))).resolves.toEqual({
        code: 'LIMIT_EXCEEDED',
        message: 'This thread is full. Start a new message in the topic.',
      });
    });
  });
});
