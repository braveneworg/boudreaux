/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';

import * as boardActions from '@/lib/actions/board-actions';
import * as archiveActions from '@/lib/actions/board-archive-actions';
import * as attachingActions from '@/lib/actions/board-attaching-actions';
import * as attachmentActions from '@/lib/actions/board-attachment-actions';
import * as moderationActions from '@/lib/actions/board-moderation-actions';
import * as pictureActions from '@/lib/actions/board-picture-actions';
import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import type { BoardActionRow } from '@/test-utils/board-action-row';
import { boardActionRows } from '@/test-utils/board-action-rows';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import type { FakeAction } from '@/test-utils/fake-action';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

/**
 * What a run answers and says, for every action the board runs, from every
 * page it runs from. What it reads again is in
 * `use-board-action-reads.spec.tsx`, and how long it is busy in
 * `use-board-action-busy.spec.tsx`. The Server Actions are faked, and so is
 * the toast, whose calls are what a reader would have been told.
 */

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
/** The rows of the entries with these names. */
const rowsOf = (...labels: string[]): BoardActionRow[] =>
  ROWS.filter(({ label }) => labels.includes(label));
const SAID_IN_A_TOAST = ROWS.filter(({ refusalSaid }) => refusalSaid === 'in a toast');
const SAID_BY_ITS_CONTROL = ROWS.filter(({ refusalSaid }) => refusalSaid === 'by its control');

const ANSWERED_WELL = { success: true, data: { id: 'a'.repeat(24) } };
const REFUSED = { success: false, error: 'That is not allowed.', code: 'FORBIDDEN' };
/** A refusal that says what is wrong with the username, as a Zod failure does. */
const USERNAME_REFUSED = {
  success: false,
  error: 'Check the highlighted fields and try again.',
  code: 'VALIDATION',
  fieldErrors: { username: ['No member has that username.'] },
};

const EMAIL_OR_USERNAME_REFUSED = {
  ...USERNAME_REFUSED,
  fieldErrors: { emailOrUsername: ['Enter an email address or a username.'] },
};

/** What the Server Action does with the next call. */
type Answers = (action: FakeAction) => void;

const answersWell: Answers = (action) => vi.mocked(action).mockResolvedValueOnce(ANSWERED_WELL);
const refuses: Answers = (action) => vi.mocked(action).mockResolvedValueOnce(REFUSED);
const namesTheUsername: Answers = (action) =>
  vi.mocked(action).mockResolvedValueOnce(USERNAME_REFUSED);
const namesTheEmailOrUsername: Answers = (action) =>
  vi.mocked(action).mockResolvedValueOnce(EMAIL_OR_USERNAME_REFUSED);
const neverArrives: Answers = (action) =>
  vi.mocked(action).mockRejectedValueOnce(new TypeError('Failed to fetch'));
const isStale: Answers = (action) => vi.mocked(action).mockRejectedValueOnce(staleActionError());

/** Run one action from a control, the Server Action answering as said. */
const runWhenIt = async (answers: Answers, { action, useControl }: BoardActionRow) => {
  answers(action);
  const { result } = renderHook(useControl, { wrapper: createQueryWrapper() });

  return act(() => result.current.run());
};

const errorToasts = (): unknown[][] => vi.mocked(toast.error).mock.calls;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useBoardAction: what a run answers', () => {
  it.each(ROWS)('$label reaches its Server Action with what the control gave it', async (row) => {
    await runWhenIt(refuses, row);

    expect(vi.mocked(row.action).mock.calls).toEqual([row.given === undefined ? [] : [row.given]]);
  });

  it.each(ROWS)('$label resolves to what its action answered', async (row) => {
    expect(await runWhenIt(answersWell, row)).toEqual(ANSWERED_WELL);
  });

  it.each(ROWS)('$label resolves to the refusal its action answered, as it came', async (row) => {
    expect(await runWhenIt(refuses, row)).toEqual(REFUSED);
  });

  it.each(ROWS)('$label resolves to its own words when the request never arrived', async (row) => {
    expect(await runWhenIt(neverArrives, row)).toEqual({
      success: false,
      error: row.notReached,
      code: 'UNKNOWN',
    });
  });

  it.each(ROWS)('$label resolves to a stale page on a page older than the deploy', async (row) => {
    expect(await runWhenIt(isStale, row)).toEqual({
      success: false,
      error: STALE_PAGE_MESSAGE,
      code: 'STALE_PAGE',
    });
  });

  it.each(rowsOf('grantModerator'))(
    '$label answers a refusal in what was said of the email or username',
    async (row) => {
      expect(await runWhenIt(namesTheEmailOrUsername, row)).toEqual({
        ...EMAIL_OR_USERNAME_REFUSED,
        error: 'Enter an email address or a username.',
      });
    }
  );

  it.each(rowsOf('allowAttaching'))(
    '$label answers a refusal in what was said of the username',
    async (row) => {
      expect(await runWhenIt(namesTheUsername, row)).toEqual({
        ...USERNAME_REFUSED,
        error: 'No member has that username.',
      });
    }
  );
});

describe('useBoardAction: what a run says', () => {
  it.each(SAID_IN_A_TOAST)('says in one toast why $label was refused', async (row) => {
    await runWhenIt(refuses, row);

    expect(errorToasts()).toEqual([[REFUSED.error]]);
  });

  it.each(SAID_BY_ITS_CONTROL)('leaves the refusal of $label to its control', async (row) => {
    await runWhenIt(refuses, row);

    expect(errorToasts()).toEqual([]);
  });

  it.each(SAID_IN_A_TOAST)('says in one toast that $label never arrived', async (row) => {
    await runWhenIt(neverArrives, row);

    expect(errorToasts()).toEqual([[row.notReached]]);
  });

  it.each(SAID_BY_ITS_CONTROL)(
    'leaves it to its control that $label never arrived',
    async (row) => {
      await runWhenIt(neverArrives, row);

      expect(errorToasts()).toEqual([]);
    }
  );

  it.each(ROWS)('tells a reader of a stale page to reload once, for $label', async (row) => {
    await runWhenIt(isStale, row);

    expect(errorToasts()).toEqual([reloadToastCall()]);
  });

  it.each(ROWS)('says nothing when $label went through', async (row) => {
    await runWhenIt(answersWell, row);

    expect([errorToasts(), vi.mocked(toast.success).mock.calls]).toEqual([[], []]);
  });

  it.each(rowsOf('removeModerator'))(
    'says what was wrong with the username when $label is refused',
    async (row) => {
      await runWhenIt(namesTheUsername, row);

      expect(errorToasts()).toEqual([['No member has that username.']]);
    }
  );

  it.each(rowsOf('disallowAttaching', 'exemptAttaching'))(
    'says the refusal itself for $label, whose entry names no field',
    async (row) => {
      await runWhenIt(namesTheUsername, row);

      expect(errorToasts()).toEqual([[USERNAME_REFUSED.error]]);
    }
  );
});
