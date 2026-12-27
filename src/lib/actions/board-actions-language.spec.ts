/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardLanguageError } from '@/lib/services/board-rules';

import { postBoardMessageAction } from './board-actions';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn(async () => ({ id: 'a'.repeat(24) })) },
}));
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: {} }));
vi.mock('@/lib/services/board-message-service', () => ({ BoardMessageService: { post: vi.fn() } }));
vi.mock('@/lib/services/board-announcement-service', () => ({ BoardAnnouncementService: {} }));

describe('a board action refused by the language filter', () => {
  it('says so apart from any other refusal', async () => {
    const user = { id: 'a'.repeat(24), username: 'ann', role: 'user' };
    vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
    vi.mocked(BoardMessageService.post).mockRejectedValueOnce(
      new BoardLanguageError('Your message contains “word”.', 'bodyHtml')
    );

    await expect(
      postBoardMessageAction({ topicId: 'b'.repeat(24), parentId: null, bodyHtml: '<p>hi</p>' })
    ).resolves.toEqual({
      success: false,
      error: 'Your message contains “word”.',
      code: 'INVALID_INPUT',
      fieldErrors: { bodyHtml: ['Your message contains “word”.'] },
      blockedLanguage: true,
    });
  });
});
