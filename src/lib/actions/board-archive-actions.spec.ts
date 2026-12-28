/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { onBoardChange } from '@/lib/board/board-change-signal';
import { BoardArchiveService } from '@/lib/services/board-archive-service';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { logSecurityEvent } from '@/lib/utils/audit-log';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import {
  archiveBoardContentAction,
  deleteBoardContentAction,
  restoreBoardContentAction,
} from './board-archive-actions';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('@/lib/utils/logger', () => ({ loggers: { board: { error: vi.fn() } } }));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-archive-service', () => ({
  BoardArchiveService: { archive: vi.fn(), restore: vi.fn(), deleteForGood: vi.fn() },
}));

const ID = 'b'.repeat(24);
const TOPIC = { kind: 'topic', id: ID } as const;
const viewer = { ...BOARD_MEMBER_VIEWER, isModerator: true };
const REFUSAL = { success: false as const, error: 'Unauthorized', code: 'FORBIDDEN' as const };
const service = vi.mocked(BoardArchiveService);

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({
    success: true,
    session: { user: { id: viewer.id } } as never,
  });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe.each([
  {
    name: 'archiveBoardContentAction',
    action: archiveBoardContentAction,
    serve: service.archive,
    gate: 'signed-in',
    event: 'board.content.archived',
  },
  {
    name: 'restoreBoardContentAction',
    action: restoreBoardContentAction,
    serve: service.restore,
    gate: 'signed-in',
    event: 'board.content.restored',
  },
  {
    name: 'deleteBoardContentAction',
    action: deleteBoardContentAction,
    serve: service.deleteForGood,
    gate: 'signed-in',
    event: 'board.content.deleted',
  },
] as const)('$name', ({ action, serve, gate, event }) => {
  it('crosses the gate, and does nothing when that refuses', async () => {
    vi.mocked(gateAction).mockResolvedValueOnce(REFUSAL);

    await expect(action(TOPIC)).resolves.toEqual(REFUSAL);
    expect([vi.mocked(gateAction).mock.calls, serve.mock.calls]).toEqual([[[gate]], []]);
  });

  it.each([
    ['a topic', TOPIC, TOPIC],
    ['a message', { kind: 'message', id: ID }, { kind: 'message', id: ID }],
    [
      'a tag, as it is stored',
      { kind: 'tag', value: '#Lathe Cut' },
      { kind: 'tag', value: 'lathe-cut' },
    ],
    ['a category', { kind: 'category', value: 'MERCH' }, { kind: 'category', value: 'MERCH' }],
  ])('hands the service %s', async (_what, input, subject) => {
    await expect(action(input)).resolves.toEqual({ success: true, data: subject });
    expect(serve.mock.calls).toEqual([[viewer, subject]]);
  });

  it.each([
    ['an id no row can have', { kind: 'topic', id: 'x' }],
    ['a category the board does not have', { kind: 'category', value: 'POTTERY' }],
    ['a tag with no letters', { kind: 'tag', value: ' # ' }],
    ['anything else', { kind: 'member', id: ID }],
  ])('refuses %s', async (_what, input) => {
    await expect(action(input)).resolves.toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(serve).not.toHaveBeenCalled();
  });

  it('tells the open boards to read again', async () => {
    const heard = vi.fn();
    const stopListening = onBoardChange(heard);

    await action(TOPIC);
    stopListening();

    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('records who did it and to what', async () => {
    await action(TOPIC);

    expect(vi.mocked(logSecurityEvent).mock.calls).toEqual([
      [{ event, userId: viewer.id, metadata: TOPIC }],
    ]);
  });

  it('answers FORBIDDEN when the service refuses who asked, and records nothing', async () => {
    serve.mockRejectedValueOnce(new BoardForbiddenError());

    await expect(action(TOPIC)).resolves.toEqual(REFUSAL);
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });
});
