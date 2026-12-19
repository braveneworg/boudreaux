/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import { notifyIfStaleServerAction } from '@/components/stale-page-toast';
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
import type { SubmitAbuseReportActionResult } from '@/lib/actions/submit-abuse-report-action';
import type { BoardActionResult } from '@/lib/types/domain/board';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';

type BoardActionRefusal = Extract<BoardActionResult<unknown>, { success: false }>;

/**
 * Why a call to a board action came to nothing: the action's own refusal,
 * or what the page made of a call that threw. `STALE_PAGE` is the page's
 * own code and no action answers it: the build that is running refused the
 * call because the page is older than the deploy.
 */
export type BoardCallFailure = Omit<BoardActionRefusal, 'code'> & {
  code: BoardActionRefusal['code'] | 'STALE_PAGE';
};

/** How a call to a board action ended. It always ends: a call never rejects. */
export type BoardCallResult<T = undefined> = { success: true; data: T } | BoardCallFailure;

/** A board action as the page calls it: the same arguments, and an answer that never rejects. */
type Settled<Action> = Action extends (
  ...args: infer Args
) => Promise<BoardActionResult<infer Data>>
  ? (...args: Args) => Promise<BoardCallResult<Data>>
  : never;

/**
 * Why the site's abuse report refused a report. It carries no `code`,
 * which is how the report dialog tells it from a {@link BoardCallFailure}.
 */
export type AbuseReportRefusal = Extract<SubmitAbuseReportActionResult, { success: false }>;

/**
 * Every Server Action the board calls, as the page calls it: the board's
 * own, and the site's abuse report, which the report dialog sends and which
 * answers in a shape of its own.
 */
export interface BoardActionCalls {
  createTopic: Settled<typeof createBoardTopicAction>;
  post: Settled<typeof postBoardMessageAction>;
  vote: Settled<typeof voteBoardMessageAction>;
  markAnnouncementsRead: Settled<typeof markBoardAnnouncementsReadAction>;
  decide: Settled<typeof decideBoardMessageAction>;
  kick: Settled<typeof kickBoardMemberAction>;
  restore: Settled<typeof restoreBoardMemberAction>;
  grantModerator: Settled<typeof grantBoardModeratorAction>;
  removeModerator: Settled<typeof removeBoardModeratorAction>;
  allowAttaching: Settled<typeof allowBoardAttachingAction>;
  disallowAttaching: Settled<typeof disallowBoardAttachingAction>;
  exemptAttaching: Settled<typeof exemptBoardAttachingAction>;
  requestUpload: Settled<typeof requestBoardUploadAction>;
  confirmUpload: Settled<typeof confirmBoardUploadAction>;
  removeDraft: Settled<typeof removeBoardDraftAction>;
  reportAbuse: (
    ...args: Parameters<typeof submitAbuseReportAction>
  ) => Promise<SubmitAbuseReportActionResult | BoardCallFailure>;
}

/** What a reader is told when the request never arrived, unless the caller has its own words. */
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';

/**
 * The Server Actions the board calls, as the page calls them. A Server
 * Action call is a network request, so it can throw where the action itself
 * only ever answers. Each of these resolves to what its action answered,
 * and to a failure when the call threw: none rejects.
 *
 * A call the server refused because the page is older than the deploy
 * resolves to a `STALE_PAGE` failure and raises the toast that reloads the
 * page. Any other throw resolves to an `UNKNOWN` failure that says
 * `notReached`.
 *
 * This is the one module meant to import those actions.
 * `board-action-imports.spec.ts` searches the sources for an import past
 * it, and says there what it does and does not find.
 *
 * @param notReached - What to say when the request never arrived.
 */
export const boardActionCalls = (notReached: string = NOT_REACHED): BoardActionCalls => {
  const settle = async <Answer>(
    call: () => Promise<Answer>
  ): Promise<Answer | BoardCallFailure> => {
    try {
      return await call();
    } catch (error) {
      return notifyIfStaleServerAction(error)
        ? { success: false, error: STALE_PAGE_MESSAGE, code: 'STALE_PAGE' }
        : { success: false, error: notReached, code: 'UNKNOWN' };
    }
  };

  return {
    createTopic: (input) => settle(() => createBoardTopicAction(input)),
    post: (input) => settle(() => postBoardMessageAction(input)),
    vote: (input) => settle(() => voteBoardMessageAction(input)),
    markAnnouncementsRead: () => settle(() => markBoardAnnouncementsReadAction()),
    decide: (input) => settle(() => decideBoardMessageAction(input)),
    kick: (input) => settle(() => kickBoardMemberAction(input)),
    restore: (input) => settle(() => restoreBoardMemberAction(input)),
    grantModerator: (input) => settle(() => grantBoardModeratorAction(input)),
    removeModerator: (input) => settle(() => removeBoardModeratorAction(input)),
    allowAttaching: (input) => settle(() => allowBoardAttachingAction(input)),
    disallowAttaching: (input) => settle(() => disallowBoardAttachingAction(input)),
    exemptAttaching: (input) => settle(() => exemptBoardAttachingAction(input)),
    requestUpload: (input) => settle(() => requestBoardUploadAction(input)),
    confirmUpload: (input) => settle(() => confirmBoardUploadAction(input)),
    removeDraft: (input) => settle(() => removeBoardDraftAction(input)),
    reportAbuse: (input) => settle(() => submitAbuseReportAction(input)),
  };
};

/**
 * Say in a toast why a call to a board action failed. A stale page is not
 * said a second time: only {@link boardActionCalls} answers `STALE_PAGE`,
 * and it has already raised the toast that reloads the page.
 */
export const toastBoardFailure = ({ error, code }: BoardCallFailure): void => {
  if (code !== 'STALE_PAGE') {
    toast.error(error);
  }
};
