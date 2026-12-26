/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_ACTIONS } from '@/components/board/board-action-entries';
import type { BoardActionName } from '@/components/board/board-action-entries';
import { useBoardAction } from '@/components/board/use-board-action';
import type { BoardActionRun, BoardRunWords } from '@/components/board/use-board-action';

import type { FakeAction } from './fake-action';

/**
 * Every action the board runs, from every page it runs from, as a spec of
 * `useBoardAction` expects it: written out here, not read from the entries,
 * so an entry that changes fails the spec.
 *
 * The Server Actions are the spec file's to fake, since a mock is the
 * file's own, and no module but the entries imports them: the spec hands
 * its fakes to {@link boardActionRows}.
 */

export const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';
export const NOT_SENT = 'That did not go through. Check your connection and try again.';
const REPORT_NOT_SENT = 'The report was not sent. Try again.';
const ID = 'a'.repeat(24);

/** A control that runs one action, with what it gives the run already in hand. */
export interface BoardActionControl {
  run: (said?: BoardRunWords) => Promise<unknown>;
  busy: boolean;
  readAgain: () => Promise<void>;
}

interface Expected {
  /** The Server Action the entry names. */
  action: FakeAction;
  /** What the reader is told when the request never arrived. */
  notReached: string;
  refusalSaid: 'in a toast' | 'by its control';
  /** What is read again once it has answered well. */
  readsAgain:
    'every board read' | 'the draft attachment' | 'the reported members' | 'the page' | 'nothing';
}

export interface BoardActionRow extends Expected {
  /** The entry's name, and the page it runs from when that is not its own. */
  label: string;
  /** What the control gives the run. */
  given: unknown;
  /** The hook, as a control mounts it. */
  useControl: () => BoardActionControl;
}

const row = <Input, Answer>(
  label: string,
  useRun: () => BoardActionRun<Input, Answer>,
  given: Input,
  expected: Expected
): BoardActionRow => ({
  label,
  given,
  ...expected,
  useControl: () => {
    const { run, busy, readAgain } = useRun();

    return { run: (said) => run(given, said), busy, readAgain };
  },
});

const expected = (
  action: FakeAction,
  refusalSaid: Expected['refusalSaid'],
  readsAgain: Expected['readsAgain'],
  notReached = NOT_REACHED
): Expected => ({ action, refusalSaid, readsAgain, notReached });

const TOAST = 'in a toast';
const CONTROL = 'by its control';
const BOARD = 'every board read';
const DRAFT = 'the draft attachment';
const ANN = { username: 'ann' };
const MEMBER = { userId: ID };

/** The Server Actions the entries name, by the names their modules export them under. */
export type BoardActionFakes = Record<
  | 'createBoardTopicAction'
  | 'postBoardMessageAction'
  | 'voteBoardMessageAction'
  | 'markBoardAnnouncementsReadAction'
  | 'decideBoardMessageAction'
  | 'makeBoardSuperUserAction'
  | 'kickBoardMemberAction'
  | 'restoreBoardMemberAction'
  | 'grantBoardModeratorAction'
  | 'removeBoardModeratorAction'
  | 'allowBoardAttachingAction'
  | 'disallowBoardAttachingAction'
  | 'exemptBoardAttachingAction'
  | 'requestBoardUploadAction'
  | 'confirmBoardUploadAction'
  | 'removeBoardDraftAction'
  | 'requestBoardPictureAction'
  | 'confirmBoardPictureAction'
  | 'submitAbuseReportAction',
  FakeAction
>;

/**
 * The rows, one for each page an action runs from. They are kept by the
 * entries' own names, so a new entry in the board's list does not compile
 * until it has a row here.
 *
 * @param fakes - The spec file's faked Server Actions.
 */
export const boardActionRows = (fakes: BoardActionFakes): BoardActionRow[] => {
  const rows: Record<BoardActionName, BoardActionRow | BoardActionRow[]> = {
    createTopic: row(
      'createTopic',
      () => useBoardAction(BOARD_ACTIONS.createTopic),
      { title: 'Flexi discs', description: '', category: 'GENERAL', tags: [] },
      expected(fakes.createBoardTopicAction, CONTROL, BOARD)
    ),
    post: row(
      'post',
      () => useBoardAction(BOARD_ACTIONS.post),
      { topicId: ID, parentId: null, bodyHtml: '<p>Hello</p>' },
      expected(fakes.postBoardMessageAction, CONTROL, BOARD)
    ),
    vote: row(
      'vote',
      () => useBoardAction(BOARD_ACTIONS.vote),
      { messageId: ID, value: 1 },
      expected(fakes.voteBoardMessageAction, TOAST, BOARD)
    ),
    markAnnouncementsRead: row(
      'markAnnouncementsRead',
      () => useBoardAction(BOARD_ACTIONS.markAnnouncementsRead),
      undefined,
      expected(fakes.markBoardAnnouncementsReadAction, CONTROL, BOARD)
    ),
    decide: row(
      'decide',
      () => useBoardAction(BOARD_ACTIONS.decide),
      { messageId: ID, status: 'APPROVED' },
      expected(fakes.decideBoardMessageAction, TOAST, BOARD)
    ),
    makeSuperUser: row(
      'makeSuperUser',
      () => useBoardAction(BOARD_ACTIONS.makeSuperUser),
      { messageId: ID },
      expected(fakes.makeBoardSuperUserAction, TOAST, BOARD)
    ),
    kick: [
      row(
        'kick',
        () => useBoardAction(BOARD_ACTIONS.kick),
        MEMBER,
        expected(fakes.kickBoardMemberAction, TOAST, BOARD)
      ),
      row(
        'kick, from the reported members,',
        () => useBoardAction(BOARD_ACTIONS.kick, { at: 'reportedMembers' }),
        MEMBER,
        expected(fakes.kickBoardMemberAction, TOAST, 'the reported members', NOT_SENT)
      ),
    ],
    restore: [
      row(
        'restore',
        () => useBoardAction(BOARD_ACTIONS.restore),
        MEMBER,
        expected(fakes.restoreBoardMemberAction, TOAST, 'the page', NOT_SENT)
      ),
      row(
        'restore, from the reported members,',
        () => useBoardAction(BOARD_ACTIONS.restore, { at: 'reportedMembers' }),
        MEMBER,
        expected(fakes.restoreBoardMemberAction, TOAST, 'the reported members', NOT_SENT)
      ),
    ],
    grantModerator: row(
      'grantModerator',
      () => useBoardAction(BOARD_ACTIONS.grantModerator),
      ANN,
      expected(fakes.grantBoardModeratorAction, CONTROL, 'the page', NOT_SENT)
    ),
    removeModerator: row(
      'removeModerator',
      () => useBoardAction(BOARD_ACTIONS.removeModerator),
      ANN,
      expected(fakes.removeBoardModeratorAction, TOAST, 'the page', NOT_SENT)
    ),
    allowAttaching: row(
      'allowAttaching',
      () => useBoardAction(BOARD_ACTIONS.allowAttaching),
      ANN,
      expected(fakes.allowBoardAttachingAction, CONTROL, BOARD)
    ),
    disallowAttaching: row(
      'disallowAttaching',
      () => useBoardAction(BOARD_ACTIONS.disallowAttaching),
      ANN,
      expected(fakes.disallowBoardAttachingAction, TOAST, BOARD)
    ),
    exemptAttaching: row(
      'exemptAttaching',
      () => useBoardAction(BOARD_ACTIONS.exemptAttaching),
      { username: 'ann', exempt: true },
      expected(fakes.exemptBoardAttachingAction, TOAST, BOARD)
    ),
    requestUpload: row(
      'requestUpload',
      () => useBoardAction(BOARD_ACTIONS.requestUpload),
      { contentType: 'audio/mpeg', fileSize: 1024, acceptAgreement: true },
      expected(fakes.requestBoardUploadAction, CONTROL, 'nothing')
    ),
    confirmUpload: row(
      'confirmUpload',
      () => useBoardAction(BOARD_ACTIONS.confirmUpload),
      { uploadKey: 'uploads/u1/key', fileName: 'demo.mp3' },
      expected(fakes.confirmBoardUploadAction, CONTROL, 'nothing')
    ),
    requestPicture: row(
      'requestPicture',
      () => useBoardAction(BOARD_ACTIONS.requestPicture),
      { contentType: 'image/jpeg', fileSize: 1024, acceptAgreement: true },
      expected(fakes.requestBoardPictureAction, CONTROL, DRAFT)
    ),
    confirmPicture: row(
      'confirmPicture',
      () => useBoardAction(BOARD_ACTIONS.confirmPicture),
      { uploadKey: 'uploads/u1/key' },
      expected(fakes.confirmBoardPictureAction, CONTROL, 'nothing')
    ),
    removeDraft: row(
      'removeDraft',
      () => useBoardAction(BOARD_ACTIONS.removeDraft),
      { attachmentId: ID },
      expected(fakes.removeBoardDraftAction, TOAST, DRAFT)
    ),
    reportAbuse: row(
      'reportAbuse',
      () => useBoardAction(BOARD_ACTIONS.reportAbuse),
      { reportedUsername: 'ann' },
      expected(fakes.submitAbuseReportAction, CONTROL, 'nothing', REPORT_NOT_SENT)
    ),
  };

  return Object.values(rows).flat();
};
