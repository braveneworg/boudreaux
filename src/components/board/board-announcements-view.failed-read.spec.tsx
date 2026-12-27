/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';

import { markBoardAnnouncementsReadAction } from '@/lib/actions/board-actions';
import type { BoardAnnouncement } from '@/lib/types/domain/board';
import { createQueryClient } from '@/test-utils/create-query-wrapper';
import { fetchAndParse } from '@/utils/fetch-and-parse';

import { BoardAnnouncementsView } from './board-announcements-view';
import { TOPIC_ID, boardViewerStateFixture } from './board-fixtures';

// The view's own spec hands it a query result the spec made up. This one
// runs the real query and the real board actions, and stands in only for
// what leaves the page (the read, and the Server Actions) and for the
// router, which the back link reads the address from.
// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/utils/fetch-and-parse', () => ({ fetchAndParse: vi.fn() }));
vi.mock('@/lib/actions/board-actions', () => ({
  createBoardTopicAction: vi.fn(),
  markBoardAnnouncementsReadAction: vi.fn(),
  postBoardMessageAction: vi.fn(),
  voteBoardMessageAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({
  allowBoardAttachingAction: vi.fn(),
  disallowBoardAttachingAction: vi.fn(),
  exemptBoardAttachingAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
  requestBoardUploadAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  grantBoardModeratorAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));

const read = vi.mocked(fetchAndParse);
const recordVisit = vi.mocked(markBoardAnnouncementsReadAction);

const UNREAD: BoardAnnouncement = {
  id: 'e'.repeat(24),
  message: 'New pressing ships Friday.',
  sentAt: '2026-12-16T18:00:00.000Z',
  unread: true,
};

beforeEach(() => {
  read.mockReset();
  recordVisit.mockReset();
});

describe('BoardAnnouncementsView, when the read after the visit fails', () => {
  it('keeps the announcements it read, and says new ones are not loading', async () => {
    // Recording the visit refreshes every board query, so the announcements
    // are read a second time: that is the read that fails.
    read.mockResolvedValueOnce([UNREAD]).mockRejectedValueOnce(new Error('Too many requests'));
    recordVisit.mockResolvedValueOnce({ success: true, data: undefined });

    render(
      <QueryClientProvider client={createQueryClient()}>
        <BoardAnnouncementsView
          viewerState={boardViewerStateFixture({ unreadAnnouncements: 1 })}
          topicId={TOPIC_ID}
        />
      </QueryClientProvider>
    );

    const line = await screen.findByText('New announcements are not loading right now.');
    expect(line).toHaveAttribute('role', 'status');
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('listitem')).toHaveTextContent('New pressing ships Friday.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
