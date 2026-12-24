/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { notifyIfStaleServerAction } from '@/components/stale-page-toast';
import { queryKeys } from '@/lib/query-keys';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';

import type { BoardActionAnswer, BoardActionEntry, BoardReadAgain } from './board-action-entries';
import type { QueryKey } from '@tanstack/react-query';

/**
 * Why a run came to nothing without its action answering. No action
 * answers `STALE_PAGE`: the build that is running refused the call because
 * the page is older than the deploy, and the reader has been told to reload.
 */
export interface BoardRunFailure {
  success: false;
  error: string;
  code: 'STALE_PAGE' | 'UNKNOWN';
  fieldErrors?: Record<string, string[]>;
}

/** One board action, as a control runs it. */
export interface BoardActionRun<Input, Answer> {
  /**
   * Run the action. Resolves to how it ended, which is what the action
   * answered or why it never did, and never rejects. By then a refusal has
   * been said, unless the entry leaves that to the control, and what the
   * entry reads again has answered.
   *
   * @param input - What the action takes.
   * @param said - `done`: what to tell the reader once the action has
   *   answered well, before anything is read again.
   */
  run: (input: Input, said?: { done: string }) => Promise<Answer | BoardRunFailure>;
  /** Whether a run is on its way: from the press until `run` resolves. */
  busy: boolean;
  /**
   * Read again what the entry names. A run does this itself; it is here
   * for the entries that read `when its control says`.
   */
  readAgain: () => Promise<void>;
}

type ReadAgain = () => Promise<void>;

/** Reads again every query under a key, and resolves once they have answered. */
const useQueriesReadAgain = (queryKey: QueryKey): ReadAgain => {
  const queryClient = useQueryClient();

  return () => queryClient.invalidateQueries({ queryKey });
};

const useEveryBoardReadAgain = (): ReadAgain => useQueriesReadAgain(queryKeys.board.all);
const useDraftAttachmentReadAgain = (): ReadAgain =>
  useQueriesReadAgain(queryKeys.board.draftAttachment());
const useReportedMembersReadAgain = (): ReadAgain =>
  useQueriesReadAgain(queryKeys.abuseReports.all);

/** Asks for the server-rendered page again and does not wait for it: there is nothing to wait on. */
const usePageReadAgain = (): ReadAgain => {
  const router = useRouter();

  return async () => router.refresh();
};

const useNothingReadAgain = (): ReadAgain => async () => undefined;

/**
 * How each thing an action leaves out of date is read again. Each is a
 * hook, so a control reaches for the query client or the router only when
 * its action's entry reads that way.
 */
const readAgainHook = (readsAgain: BoardReadAgain): (() => ReadAgain) => {
  switch (readsAgain) {
    case 'every board read':
      return useEveryBoardReadAgain;
    case 'the draft attachment':
      return useDraftAttachmentReadAgain;
    case 'the reported members':
      return useReportedMembersReadAgain;
    case 'the page':
      return usePageReadAgain;
    case 'nothing':
      return useNothingReadAgain;
  }
};

/** What a call that threw is resolved to; a stale page raises the toast that reloads it. */
const failureOf = (error: unknown, notReached: string): BoardRunFailure =>
  notifyIfStaleServerAction(error)
    ? { success: false, error: STALE_PAGE_MESSAGE, code: 'STALE_PAGE' }
    : { success: false, error: notReached, code: 'UNKNOWN' };

type Refusal = Extract<BoardActionAnswer, { success: false }>;

/** The words a refusal is said in: what the answer said of the entry's field, when it did. */
const wordsOf = (refusal: Refusal, field: 'username' | undefined): string => {
  const ofTheField = field === 'username' ? refusal.fieldErrors?.username?.at(0) : undefined;

  return ofTheField ?? refusal.error;
};

/** Whether a failure is the stale page, which the toast that reloads it has already said. */
const isStalePage = (failure: object): boolean =>
  'code' in failure && failure.code === 'STALE_PAGE';

/**
 * Runs one board action from a control: the one module a control goes
 * through to reach a Server Action. The run never rejects, is busy until it
 * ends, says a refusal once, and reads again what the action left out of
 * date. What each of those is for an action is its entry in `BOARD_ACTIONS`;
 * a control gives the entry and the input, and does what is its own with
 * the answer.
 *
 * A request that never arrived, or one the server refused because the page
 * is older than the deploy, resolves to a {@link BoardRunFailure}. The stale
 * page is said in the toast that reloads it, and in no other.
 *
 * @param entry - The action's entry in `BOARD_ACTIONS`. It must stay the
 *   same for as long as the control is mounted, and so must `options`:
 *   which read the hook reaches for depends on them.
 * @param options - `at`: the other page the action runs from, for an entry that lists it.
 */
export const useBoardAction = <
  Answer extends BoardActionAnswer,
  Input = void,
  Entry extends BoardActionEntry<Input, Answer> = BoardActionEntry<Input, Answer>,
>(
  entry: Entry & BoardActionEntry<Input, Answer>,
  options?: Entry extends { at: object } ? { at: 'reportedMembers' } : never
): BoardActionRun<Input, Answer> => {
  const there = options?.at === 'reportedMembers' ? entry.at?.reportedMembers : undefined;
  const { notReached, readsAgain } = there ?? entry;
  const useReadAgain = readAgainHook(readsAgain);
  const readAgain = useReadAgain();
  const [onTheirWay, setOnTheirWay] = useState(0);

  const answerOf = async (input: Input): Promise<Answer | BoardRunFailure> => {
    try {
      return await entry.action(input);
    } catch (error) {
      return failureOf(error, notReached);
    }
  };

  const end = async (
    answer: Answer | BoardRunFailure,
    done: string | undefined
  ): Promise<Answer | BoardRunFailure> => {
    if (answer.success) {
      if (done !== undefined) {
        toast.success(done);
      }
      if (entry.readsWhen !== 'when its control says') {
        await readAgain();
      }

      return answer;
    }

    const refusal = { ...answer, error: wordsOf(answer, entry.refusalField) };
    if (entry.refusalSaid === 'in a toast' && !isStalePage(refusal)) {
      toast.error(refusal.error);
    }
    if (entry.readsWhen === 'whatever it answers') {
      await readAgain();
    }

    return refusal;
  };

  const run = async (input: Input, said?: { done: string }): Promise<Answer | BoardRunFailure> => {
    setOnTheirWay((count) => count + 1);
    try {
      return await end(await answerOf(input), said?.done);
    } finally {
      setOnTheirWay((count) => count - 1);
    }
  };

  return { run, busy: onTheirWay > 0, readAgain };
};
