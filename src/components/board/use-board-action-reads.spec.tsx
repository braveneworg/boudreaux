/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, waitFor } from '@testing-library/react';

import * as boardActions from '@/lib/actions/board-actions';
import * as archiveActions from '@/lib/actions/board-archive-actions';
import * as attachingActions from '@/lib/actions/board-attaching-actions';
import * as attachmentActions from '@/lib/actions/board-attachment-actions';
import * as moderationActions from '@/lib/actions/board-moderation-actions';
import * as pictureActions from '@/lib/actions/board-picture-actions';
import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import { openBoardActionPage, startBoardRun } from '@/test-utils/board-action-page';
import type { BoardActionRow } from '@/test-utils/board-action-row';
import { boardActionRows } from '@/test-utils/board-action-rows';

/**
 * What a run reads again. The query client is the real one, with three
 * reads on the page that it would refetch: a topic list and the draft
 * attachment, both the board's, and the admin's reported members. The
 * Server Actions are faked, and so is the router, which no unit test has:
 * its `refresh` is what reads a server-rendered page again.
 */

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({
  createBoardTopicAction: vi.fn(),
  postBoardMessageAction: vi.fn(),
  voteBoardMessageAction: vi.fn(),
  markBoardAnnouncementsReadAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({
  allowBoardAttachingAction: vi.fn(),
  disallowBoardAttachingAction: vi.fn(),
  exemptBoardAttachingAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-picture-actions', () => ({
  requestBoardPictureAction: vi.fn(),
  confirmBoardPictureAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-archive-actions', () => ({
  archiveBoardContentAction: vi.fn(),
  restoreBoardContentAction: vi.fn(),
  deleteBoardContentAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  makeBoardSuperUserAction: vi.fn(),
  decideBoardMessageAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
  grantBoardModeratorAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));

const ROWS = boardActionRows({
  ...boardActions,
  ...archiveActions,
  ...attachingActions,
  ...attachmentActions,
  ...moderationActions,
  ...pictureActions,
  submitAbuseReportAction,
});

/** What was read again: each of the page's three reads, and the page itself. */
const NOTHING = { topics: 0, draft: 0, reported: 0, page: 0 };
const THE_DRAFT_ATTACHMENT = { ...NOTHING, draft: 1 };

/** What each thing an entry reads again comes to, on this page. */
const READ_AGAIN = new Map<BoardActionRow['readsAgain'], typeof NOTHING>([
  ['every board read', { ...NOTHING, topics: 1, draft: 1 }],
  ['the draft attachment', THE_DRAFT_ATTACHMENT],
  ['the reported members', { ...NOTHING, reported: 1 }],
  ['the page', { ...NOTHING, page: 1 }],
  ['nothing', NOTHING],
]);

/** The runs that wait on a read made with the query client. */
const WAITING_RUNS = ROWS.filter(
  ({ readsAgain }) => readsAgain !== 'the page' && readsAgain !== 'nothing'
);

/**
 * What a run reads again though it was refused or never arrived. What it was
 * about may be gone already: a draft attachment that could not be removed,
 * or a row of the archive that another moderator restored.
 */
const readAnyway = ({ label, readsAgain }: BoardActionRow) =>
  ['removeDraft', 'restoreArchived'].includes(label) ? READ_AGAIN.get(readsAgain) : NOTHING;

const ANSWERED_WELL = { success: true, data: {} };
const REFUSED = { success: false, error: 'That is not allowed.', code: 'FORBIDDEN' };

/** Open the page with a control on it, and count the page's own re-read with its three reads. */
const openPage = async ({ useControl }: BoardActionRow) => {
  const { reReads, ...page } = await openBoardActionPage(useControl);

  return { ...page, readAgain: () => ({ ...reReads(), page: refresh.mock.calls.length }) };
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useBoardAction: what a run reads again', () => {
  it.each(ROWS)('$label reads again $readsAgain, once it answers well', async (row) => {
    vi.mocked(row.action).mockResolvedValueOnce(ANSWERED_WELL);
    const { control, readAgain } = await openPage(row);

    await act(() => control.current.run());

    expect(readAgain()).toEqual(READ_AGAIN.get(row.readsAgain));
  });

  it.each(ROWS)('$label reads no more than this again once it is refused', async (row) => {
    vi.mocked(row.action).mockResolvedValueOnce(REFUSED);
    const { control, readAgain } = await openPage(row);

    await act(() => control.current.run());

    expect(readAgain()).toEqual(readAnyway(row));
  });

  it.each(ROWS)('$label reads no more than this again once it never arrived', async (row) => {
    vi.mocked(row.action).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { control, readAgain } = await openPage(row);

    await act(() => control.current.run());

    expect(readAgain()).toEqual(readAnyway(row));
  });

  it.each(WAITING_RUNS)('$label resolves only once $readsAgain has answered again', async (row) => {
    vi.mocked(row.action).mockResolvedValueOnce(ANSWERED_WELL);
    const { control, readAgain, holdReReads } = await openPage(row);
    const answer = holdReReads();

    const run = startBoardRun(() => control.current.run());
    await waitFor(() => expect(readAgain()).toEqual(READ_AGAIN.get(row.readsAgain)));
    const endedWhileReading = run.ended;
    answer();
    await act(() => run.promise);

    expect([endedWhileReading, run.ended]).toEqual([false, true]);
  });

  it.each(ROWS.filter(({ label }) => label.endsWith('Upload')))(
    'reads the draft attachment again when the control of $label says',
    async (row) => {
      const { control, readAgain } = await openPage(row);

      await act(() => control.current.readAgain());

      expect(readAgain()).toEqual(THE_DRAFT_ATTACHMENT);
    }
  );
});
