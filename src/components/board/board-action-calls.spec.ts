/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import {
  createBoardTopicAction,
  markBoardAnnouncementsReadAction,
  postBoardMessageAction,
  voteBoardMessageAction,
} from '@/lib/actions/board-actions';
import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from '@/lib/actions/board-attaching-actions';
import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import {
  decideBoardMessageAction,
  grantBoardModeratorAction,
  kickBoardMemberAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { boardActionCalls, toastBoardFailure } from './board-action-calls';

import type { BoardActionCalls } from './board-action-calls';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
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
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  grantBoardModeratorAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));

type ActionMock = ReturnType<typeof vi.fn>;

/** One of the seam's calls, whatever it takes. */
type AnyCall = (input: never) => Promise<unknown>;

/**
 * The action each call has to reach. It is typed by the seam's own names,
 * so a call added to the seam does not compile until it is added here.
 */
const ACTION_OF: Record<keyof BoardActionCalls, ActionMock> = {
  createTopic: vi.mocked(createBoardTopicAction),
  post: vi.mocked(postBoardMessageAction),
  vote: vi.mocked(voteBoardMessageAction),
  markAnnouncementsRead: vi.mocked(markBoardAnnouncementsReadAction),
  decide: vi.mocked(decideBoardMessageAction),
  kick: vi.mocked(kickBoardMemberAction),
  restore: vi.mocked(restoreBoardMemberAction),
  grantModerator: vi.mocked(grantBoardModeratorAction),
  removeModerator: vi.mocked(removeBoardModeratorAction),
  allowAttaching: vi.mocked(allowBoardAttachingAction),
  disallowAttaching: vi.mocked(disallowBoardAttachingAction),
  exemptAttaching: vi.mocked(exemptBoardAttachingAction),
  requestUpload: vi.mocked(requestBoardUploadAction),
  confirmUpload: vi.mocked(confirmBoardUploadAction),
  removeDraft: vi.mocked(removeBoardDraftAction),
  reportAbuse: vi.mocked(submitAbuseReportAction),
};

const everyCall = Object.entries(ACTION_OF);
/** The calls that hand their action what they were given: all but the one that takes nothing. */
const callsWithInput = everyCall.filter(([name]) => name !== 'markAnnouncementsRead');

/** The seam's call of that name. */
const callNamed = (name: string): AnyCall => {
  const call = new Map<string, AnyCall>(Object.entries(boardActionCalls())).get(name);
  if (call === undefined) {
    throw new Error(`The seam has no call named ${name}.`);
  }

  return call;
};

const USER = { userId: 'a'.repeat(24) };
const refusal = {
  success: false as const,
  error: 'You have been removed from the board.',
  code: 'BANNED' as const,
};

/** Every error toast shown so far. */
const errorToasts = (): unknown[][] => vi.mocked(toast.error).mock.calls;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('boardActionCalls', () => {
  it.each(callsWithInput)(
    '%s reaches its own action with what it was given',
    async (name, action) => {
      const answer = { success: true, data: { reached: name } };
      action.mockResolvedValueOnce(answer);

      await expect(callNamed(name)({ sent: name } as never)).resolves.toEqual(answer);
      expect(action.mock.calls).toEqual([[{ sent: name }]]);
    }
  );

  it('marks the announcements read, which takes nothing', async () => {
    const answer = { success: true as const, data: undefined };
    vi.mocked(markBoardAnnouncementsReadAction).mockResolvedValueOnce(answer);

    await expect(boardActionCalls().markAnnouncementsRead()).resolves.toEqual(answer);
    expect(vi.mocked(markBoardAnnouncementsReadAction).mock.calls).toEqual([[]]);
  });

  it('answers a refusal as it came', async () => {
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce(refusal);

    await expect(boardActionCalls().kick(USER)).resolves.toEqual(refusal);
  });

  it.each(everyCall)(
    '%s answers a page older than the deploy as a stale page',
    async (name, action) => {
      action.mockRejectedValueOnce(staleActionError());

      await expect(callNamed(name)({ sent: name } as never)).resolves.toEqual({
        success: false,
        error: STALE_PAGE_MESSAGE,
        code: 'STALE_PAGE',
      });
    }
  );

  it.each(everyCall)(
    '%s answers a request that never arrived as a failure',
    async (name, action) => {
      action.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await expect(callNamed(name)({ sent: name } as never)).resolves.toEqual({
        success: false,
        error: 'We could not reach the board. Check your connection and try again.',
        code: 'UNKNOWN',
      });
    }
  );

  it('says a request that never arrived in the caller’s words when it has them', async () => {
    vi.mocked(kickBoardMemberAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(boardActionCalls('That did not go through.').kick(USER)).resolves.toEqual({
      success: false,
      error: 'That did not go through.',
      code: 'UNKNOWN',
    });
  });

  it('shows no toast for a request that never arrived: its caller says it', async () => {
    vi.mocked(kickBoardMemberAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await boardActionCalls().kick(USER);

    expect(errorToasts()).toEqual([]);
  });

  it('raises the toast that reloads the page, once, for a stale page', async () => {
    vi.mocked(kickBoardMemberAction).mockRejectedValueOnce(staleActionError());

    await boardActionCalls().kick(USER);

    expect(errorToasts()).toEqual([reloadToastCall()]);
  });
});

describe('toastBoardFailure', () => {
  it('says a refusal in a toast', () => {
    toastBoardFailure(refusal);

    expect(errorToasts()).toEqual([['You have been removed from the board.']]);
  });

  it('adds nothing for a stale page, which the reload toast has said', () => {
    toastBoardFailure({ success: false, error: STALE_PAGE_MESSAGE, code: 'STALE_PAGE' });

    expect(errorToasts()).toEqual([]);
  });
});
