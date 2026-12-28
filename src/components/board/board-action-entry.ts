/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What a Server Action answers, as far as running it goes: it went through, or why it did not. */
export type BoardActionAnswer =
  { success: true } | { success: false; error: string; fieldErrors?: Record<string, string[]> };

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
   * The field the action names a member or a user by. When an answer says
   * what is wrong with that field, those are the words of the refusal.
   */
  refusalField?: 'username' | 'emailOrUsername';
  /** Another page the action runs from, and what is said and read again there. */
  at?: { reportedMembers: Pick<BoardActionEntry<Input, Answer>, 'notReached' | 'readsAgain'> };
}
