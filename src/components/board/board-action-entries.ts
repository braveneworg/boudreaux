/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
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
  makeBoardSuperUserAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import {
  confirmBoardPictureAction,
  requestBoardPictureAction,
} from '@/lib/actions/board-picture-actions';
import { submitAbuseReportAction } from '@/lib/actions/submit-abuse-report-action';
import type { SubmitAbuseReportActionResult } from '@/lib/actions/submit-abuse-report-action';
import type { SubmitAbuseReportInput } from '@/lib/validation/abuse-report-schema';
import type {
  ConfirmBoardPictureInput,
  ConfirmBoardUploadInput,
  RequestBoardUploadInput,
  removeBoardDraftSchema,
} from '@/lib/validation/board-attachment-schema';
import type {
  BoardDecisionInput,
  BoardSuperUserInput,
  BoardVoteInput,
  CreateBoardTopicRequest,
  PostBoardMessageRequest,
  boardAttachExemptInputSchema,
  boardMemberInputSchema,
  boardUsernameInputSchema,
} from '@/lib/validation/board-schema';

import type { z } from 'zod';

type MemberInput = z.input<typeof boardMemberInputSchema>;
type UsernameInput = z.input<typeof boardUsernameInputSchema>;

/** What a Server Action answers, as far as running it goes: it went through, or why it did not. */
export type BoardActionAnswer =
  { success: true } | { success: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Why the site's abuse report refused a report. It carries no `code`, which
 * is how the report dialog tells it from a request that never arrived.
 */
export type AbuseReportRefusal = Extract<SubmitAbuseReportActionResult, { success: false }>;

/**
 * What an action leaves out of date, which is read again after it. `every
 * board read` is every query under `queryKeys.board.all`, the draft
 * attachment among them; `the page` is the server-rendered page, by
 * `router.refresh()`.
 */
export type BoardReadAgain =
  'every board read' | 'the draft attachment' | 'the reported members' | 'the page' | 'nothing';

/** One board action: what running it from a control needs to know, and nothing a control does. */
export interface BoardActionEntry<Input, Answer extends BoardActionAnswer> {
  /** The Server Action, given what the control gives the run. */
  action: (input: Input) => Promise<Answer>;
  /** What the reader is told when the request never arrived. */
  notReached: string;
  readsAgain: BoardReadAgain;
  /**
   * When it is read again: once the action answers well, unless said.
   * `when its control says` is for an action that is one step of several,
   * whose control reads again once the last step has ended.
   */
  readsWhen?: 'whatever it answers' | 'when its control says';
  /** Who says a refusal: the run, in a toast, or the control, in its own place. */
  refusalSaid: 'in a toast' | 'by its control';
  /**
   * The field the action names a member by. When an answer says what is
   * wrong with that field, those are the words of the refusal.
   */
  refusalField?: 'username';
  /** Another page the action runs from, and what is said and read again there. */
  at?: { reportedMembers: Pick<BoardActionEntry<Input, Answer>, 'notReached' | 'readsAgain'> };
}

/** Said when the request never arrived: on the board, and on the admin's pages. */
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';
const NOT_SENT = 'That did not go through. Check your connection and try again.';
/** Also what the report dialog says of a report the site could not take, for a reason it does not name. */
export const REPORT_NOT_SENT = 'The report was not sent. Try again.';

/**
 * Every Server Action the board runs, each listed once: the board's own, and
 * the site's abuse report, which the report dialog sends and which answers
 * in a shape of its own. A new action is one entry here.
 *
 * This is the one module that imports those actions, and a control runs
 * one by handing its entry to `useBoardAction`, which is the one caller of an
 * entry's `action`. `board-action-imports.spec.ts` searches the sources for
 * an import or a use past either, and says there what it does and does not
 * find.
 */
export const BOARD_ACTIONS = {
  createTopic: {
    action: (input: CreateBoardTopicRequest) => createBoardTopicAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'by its control',
  },
  post: {
    action: (input: PostBoardMessageRequest) => postBoardMessageAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'by its control',
  },
  vote: {
    action: (input: BoardVoteInput) => voteBoardMessageAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
  },
  // Recorded when the announcements open, not when the reader asks: its control says nothing.
  markAnnouncementsRead: {
    action: () => markBoardAnnouncementsReadAction(),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'by its control',
  },
  decide: {
    action: (input: BoardDecisionInput) => decideBoardMessageAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
  },
  makeSuperUser: {
    action: (input: BoardSuperUserInput) => makeBoardSuperUserAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
  },
  kick: {
    action: (input: MemberInput) => kickBoardMemberAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
    at: { reportedMembers: { notReached: NOT_SENT, readsAgain: 'the reported members' } },
  },
  restore: {
    action: (input: MemberInput) => restoreBoardMemberAction(input),
    notReached: NOT_SENT,
    readsAgain: 'the page',
    refusalSaid: 'in a toast',
    at: { reportedMembers: { notReached: NOT_SENT, readsAgain: 'the reported members' } },
  },
  grantModerator: {
    action: (input: UsernameInput) => grantBoardModeratorAction(input),
    notReached: NOT_SENT,
    readsAgain: 'the page',
    refusalSaid: 'by its control',
    refusalField: 'username',
  },
  removeModerator: {
    action: (input: UsernameInput) => removeBoardModeratorAction(input),
    notReached: NOT_SENT,
    readsAgain: 'the page',
    refusalSaid: 'in a toast',
    refusalField: 'username',
  },
  allowAttaching: {
    action: (input: UsernameInput) => allowBoardAttachingAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'by its control',
    refusalField: 'username',
  },
  disallowAttaching: {
    action: (input: UsernameInput) => disallowBoardAttachingAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
  },
  exemptAttaching: {
    action: (input: z.input<typeof boardAttachExemptInputSchema>) =>
      exemptBoardAttachingAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'every board read',
    refusalSaid: 'in a toast',
  },
  // The upload's first and last steps. It reads once, when the last has ended.
  requestUpload: {
    action: (input: RequestBoardUploadInput) => requestBoardUploadAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'the draft attachment',
    readsWhen: 'when its control says',
    refusalSaid: 'by its control',
  },
  confirmUpload: {
    action: (input: ConfirmBoardUploadInput) => confirmBoardUploadAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'the draft attachment',
    readsWhen: 'when its control says',
    refusalSaid: 'by its control',
  },
  // Read again either way: a draft attachment that could not be removed may be gone already.
  removeDraft: {
    action: (input: z.input<typeof removeBoardDraftSchema>) => removeBoardDraftAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'the draft attachment',
    readsWhen: 'whatever it answers',
    refusalSaid: 'in a toast',
  },
  // A picture is in no read until it is posted: the dialog asks after its own. Its
  // request can accept the upload agreement, which is read with the draft attachment.
  requestPicture: {
    action: (input: RequestBoardUploadInput) => requestBoardPictureAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'the draft attachment',
    refusalSaid: 'by its control',
  },
  confirmPicture: {
    action: (input: ConfirmBoardPictureInput) => confirmBoardPictureAction(input),
    notReached: NOT_REACHED,
    readsAgain: 'nothing',
    refusalSaid: 'by its control',
  },
  reportAbuse: {
    action: (input: SubmitAbuseReportInput) => submitAbuseReportAction(input),
    notReached: REPORT_NOT_SENT,
    readsAgain: 'nothing',
    refusalSaid: 'by its control',
  },
} satisfies Record<string, BoardActionEntry<never, BoardActionAnswer>>;

/** The name of each entry. A spec's table typed by it does not compile until a new entry has a row. */
export type BoardActionName = keyof typeof BOARD_ACTIONS;
