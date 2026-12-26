/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { boardActionLimiter } from '@/lib/config/rate-limit-tiers';
import { BoardAnnouncementService } from '@/lib/services/board-announcement-service';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardForbiddenError, BoardRuleError } from '@/lib/services/board-rules';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer, BoardVoteOutcome } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';

import {
  createBoardTopicAction,
  markBoardAnnouncementsReadAction,
  postBoardMessageAction,
  voteBoardMessageAction,
} from './board-actions';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: { create: vi.fn() } }));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { post: vi.fn(), vote: vi.fn() },
}));
vi.mock('@/lib/services/board-announcement-service', () => ({
  BoardAnnouncementService: { markRead: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const ID = 'b'.repeat(24);
const user = { id: USER_ID, username: 'ann', role: 'user' };
const viewer: BoardViewer = {
  id: USER_ID,
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};

const REFUSAL = {
  success: false as const,
  error: 'Unauthorized',
  code: 'UNAUTHENTICATED' as const,
};

const topic = { title: 'Flexi discs', description: '', category: 'RECORDS', tags: [] };
const message = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>' };

beforeEach(() => {
  vi.mocked(boardActionLimiter.check).mockReset();
  vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe.each([
  ['createBoardTopicAction', createBoardTopicAction, topic],
  ['postBoardMessageAction', postBoardMessageAction, message],
  ['voteBoardMessageAction', voteBoardMessageAction, { messageId: ID, value: 1 }],
  ['markBoardAnnouncementsReadAction', markBoardAnnouncementsReadAction, undefined],
] as const)('%s', (_name, action, input) => {
  it('crosses the gate as signed-in', async () => {
    await action(input);

    expect(vi.mocked(gateAction).mock.calls).toEqual([['signed-in']]);
  });

  it('answers the gate’s refusal and reads nothing', async () => {
    vi.mocked(gateAction).mockResolvedValue(REFUSAL);

    await expect(action(input)).resolves.toEqual(REFUSAL);
    expect(BoardViewerService.resolve).not.toHaveBeenCalled();
    expect(boardActionLimiter.check).not.toHaveBeenCalled();
  });

  it('counts against the member’s own limit', async () => {
    await action(input);

    expect(vi.mocked(boardActionLimiter.check).mock.calls).toEqual([[60, USER_ID]]);
  });

  it('refuses a member past the limit, and does nothing', async () => {
    vi.mocked(boardActionLimiter.check).mockRejectedValueOnce(new Error('limit'));

    await expect(action(input)).resolves.toEqual({
      success: false,
      error: 'You are doing that very fast. Wait a minute, then try again.',
      code: 'LIMIT_EXCEEDED',
    });
    expect(BoardViewerService.resolve).not.toHaveBeenCalled();
  });
});

describe('createBoardTopicAction', () => {
  it('starts the topic as the board’s view of the session’s user', async () => {
    const row = { id: ID, title: 'Flexi discs' };
    vi.mocked(BoardTopicService.create).mockResolvedValueOnce(row as never);

    await expect(createBoardTopicAction(topic)).resolves.toEqual({ success: true, data: row });
    expect(vi.mocked(BoardViewerService.resolve).mock.calls).toEqual([[user]]);
    expect(vi.mocked(BoardTopicService.create).mock.calls).toEqual([
      [viewer, { ...topic, attachmentId: null }],
    ]);
  });

  it('puts what the form got wrong on its fields, and asks the service nothing', async () => {
    await expect(createBoardTopicAction({ ...topic, title: 'ab' })).resolves.toEqual({
      success: false,
      error: 'Check the highlighted fields and try again.',
      code: 'INVALID_INPUT',
      fieldErrors: { title: ['Give the topic a title of at least 3 characters.'] },
    });
    expect(BoardTopicService.create).not.toHaveBeenCalled();
  });

  it('shows a rule the service raised as it was written', async () => {
    vi.mocked(BoardTopicService.create).mockRejectedValueOnce(
      new BoardRuleError('LIMIT_EXCEEDED', 'You can start 5 topics a day. Try again tomorrow.')
    );

    await expect(createBoardTopicAction(topic)).resolves.toEqual({
      success: false,
      error: 'You can start 5 topics a day. Try again tomorrow.',
      code: 'LIMIT_EXCEEDED',
    });
  });
});

describe('postBoardMessageAction', () => {
  it('posts the message and answers its view', async () => {
    const view = { id: ID, status: 'HELD' };
    vi.mocked(BoardMessageService.post).mockResolvedValueOnce(view as never);

    await expect(postBoardMessageAction(message)).resolves.toEqual({ success: true, data: view });
    expect(vi.mocked(BoardMessageService.post).mock.calls).toEqual([
      [viewer, { ...message, attachmentId: null }],
    ]);
  });

  it('lands a rule on the field it names', async () => {
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(
      new BoardRuleError('INVALID_INPUT', 'Write a message first.', 'bodyHtml')
    );

    await expect(postBoardMessageAction(message)).resolves.toEqual({
      success: false,
      error: 'Write a message first.',
      code: 'INVALID_INPUT',
      fieldErrors: { bodyHtml: ['Write a message first.'] },
    });
  });

  it('says nothing of a database failure but that it failed', async () => {
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(
      new DataError('UNAVAILABLE', 'connect ECONNREFUSED 10.0.0.5:27017', new Error('raw'))
    );

    await expect(postBoardMessageAction(message)).resolves.toEqual({
      success: false,
      error: 'We could not post your message. Please try again.',
      code: 'UNAVAILABLE',
    });
  });

  // On the dev server a repository compiled into another route raises a data
  // error that is one in every field and still fails `instanceof`.
  it('reads a database failure’s code by the error’s name', async () => {
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:27017'), {
        name: 'DataError',
        code: 'UNAVAILABLE',
        cause: new Error('raw'),
      })
    );

    await expect(postBoardMessageAction(message)).resolves.toEqual({
      success: false,
      error: 'We could not post your message. Please try again.',
      code: 'UNAVAILABLE',
    });
  });

  // What a write's own transaction refuses a member removed while it was on
  // its way: a data error the repository raised itself, so with no cause.
  it('tells a member removed mid-request what the board tells a removed member', async () => {
    const words = 'You were removed from the message board. You can still read it.';
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(
      new DataError('INVALID_INPUT', words)
    );

    await expect(postBoardMessageAction(message)).resolves.toEqual({
      success: false,
      error: words,
      code: 'INVALID_INPUT',
    });
  });

  it('answers a moderator-only refusal as forbidden', async () => {
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(new BoardForbiddenError());

    await expect(postBoardMessageAction(message)).resolves.toEqual({
      success: false,
      error: 'Unauthorized',
      code: 'FORBIDDEN',
    });
  });
});

describe('voteBoardMessageAction', () => {
  it('casts the vote and answers the new counts', async () => {
    const outcome: BoardVoteOutcome = { upCount: 1, downCount: 0, myVote: 1 };
    vi.mocked(BoardMessageService.vote).mockResolvedValueOnce(outcome);

    await expect(voteBoardMessageAction({ messageId: ID, value: 1 })).resolves.toEqual({
      success: true,
      data: outcome,
    });
    expect(vi.mocked(BoardMessageService.vote).mock.calls).toEqual([[viewer, ID, 1]]);
  });

  it('refuses a vote that is neither up nor down', async () => {
    await expect(voteBoardMessageAction({ messageId: ID, value: 3 })).resolves.toMatchObject({
      success: false,
      code: 'INVALID_INPUT',
    });
    expect(BoardMessageService.vote).not.toHaveBeenCalled();
  });
});

describe('markBoardAnnouncementsReadAction', () => {
  it('records that the member opened the announcements', async () => {
    await expect(markBoardAnnouncementsReadAction()).resolves.toEqual({
      success: true,
      data: undefined,
    });
    expect(vi.mocked(BoardAnnouncementService.markRead).mock.calls).toEqual([[viewer]]);
  });
});
