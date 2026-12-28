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

import type { BoardActionAnswer, BoardActionEntry, BoardReadAgain } from './board-action-entry';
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
  /** Never set. Named so a control can read the field of a refusal without telling the two apart. */
  fieldErrors?: undefined;
  /** Never set, for the same reason. */
  blockedLanguage?: undefined;
}

/** What a control has the run say for it. */
export interface BoardRunWords {
  /** Told to the reader once the action has answered well, before anything is read again. */
  done: string;
}

/** The other page an action runs from, for an entry that lists it. */
export interface BoardRunPlace {
  at: 'reportedMembers';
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
   * @param said - What the run says for the control. A control that says
   *   it only once the read has answered says it itself, after the run.
   */
  run: (input: Input, said?: BoardRunWords) => Promise<Answer | BoardRunFailure>;
  /** Whether a run is on its way: from the press until `run` resolves. */
  busy: boolean;
  /**
   * Read again what the entry names. A run does this itself; it is here
   * for the entries that read `when its control says`.
   */
  readAgain: () => Promise<void>;
}

/**
 * How each thing an action leaves out of date is read again. The queries
 * resolve once they have answered. The server-rendered page is asked for
 * and not waited on: there is nothing to wait on.
 */
const useReadAgain = (readsAgain: BoardReadAgain): (() => Promise<void>) => {
  const queryClient = useQueryClient();
  const router = useRouter();
  const queriesUnder = (queryKey: QueryKey): Promise<void> =>
    queryClient.invalidateQueries({ queryKey });

  return async () => {
    switch (readsAgain) {
      case 'every board read':
        return queriesUnder(queryKeys.board.all);
      case 'the draft attachment':
        return queriesUnder(queryKeys.board.draftAttachment());
      case 'the reported members':
        return queriesUnder(queryKeys.abuseReports.all);
      case 'the page':
        return router.refresh();
      case 'nothing':
        return undefined;
    }
  };
};

/** What a call that threw is resolved to; a stale page raises the toast that reloads it. */
const failureOf = (error: unknown, notReached: string): BoardRunFailure =>
  notifyIfStaleServerAction(error)
    ? { success: false, error: STALE_PAGE_MESSAGE, code: 'STALE_PAGE' }
    : { success: false, error: notReached, code: 'UNKNOWN' };

type Refusal = Extract<BoardActionAnswer, { success: false }>;

type RefusalField = BoardActionEntry<never, never>['refusalField'];

/** What a refusal said of the entry's field, when the entry names one and the answer spoke of it. */
const saidOfTheField = ({ fieldErrors }: Refusal, field: RefusalField): string | undefined => {
  switch (field) {
    case 'username':
      return fieldErrors?.username?.at(0);
    case 'emailOrUsername':
      return fieldErrors?.emailOrUsername?.at(0);
    default:
      return undefined;
  }
};

/** The words a refusal is said in: what the answer said of the entry's field, when it did. */
const wordsOf = (refusal: Refusal, field: RefusalField): string =>
  saidOfTheField(refusal, field) ?? refusal.error;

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
 * @param entry - The action's entry in `BOARD_ACTIONS`.
 * @param options - The other page the action runs from, for an entry that lists it.
 */
export const useBoardAction = <
  Answer extends BoardActionAnswer,
  Input = void,
  Entry extends BoardActionEntry<Input, Answer> = BoardActionEntry<Input, Answer>,
>(
  entry: Entry & BoardActionEntry<Input, Answer>,
  options?: Entry extends { at: object } ? BoardRunPlace : never
): BoardActionRun<Input, Answer> => {
  const there = options?.at === 'reportedMembers' ? entry.at?.reportedMembers : undefined;
  const { notReached, readsAgain } = there ?? entry;
  const readAgain = useReadAgain(readsAgain);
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

  const run = async (input: Input, said?: BoardRunWords): Promise<Answer | BoardRunFailure> => {
    setOnTheirWay((count) => count + 1);
    try {
      return await end(await answerOf(input), said?.done);
    } finally {
      setOnTheirWay((count) => count - 1);
    }
  };

  return { run, busy: onTheirWay > 0, readAgain };
};
