/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageView, BoardTopicRow, BoardVoteOutcome } from '@/lib/types/domain/board';
import type {
  BoardDecisionInput,
  BoardVoteInput,
  CreateBoardTopicInput,
  PostBoardMessageRequest,
} from '@/lib/validation/board-schema';

import { boardActionCalls } from './board-action-calls';

import type { BoardCallResult } from './board-action-calls';

const calls = boardActionCalls();

/** Everything a reader can do on the board. Each resolves to the action's result and never throws. */
export interface BoardActions {
  createTopic: (input: CreateBoardTopicInput) => Promise<BoardCallResult<BoardTopicRow>>;
  post: (input: PostBoardMessageRequest) => Promise<BoardCallResult<BoardMessageView>>;
  vote: (input: BoardVoteInput) => Promise<BoardCallResult<BoardVoteOutcome>>;
  decide: (input: BoardDecisionInput) => Promise<BoardCallResult<BoardMessageView>>;
  kick: (userId: string) => Promise<BoardCallResult<{ userId: string }>>;
  /** Let the member with a username attach video and audio. */
  allowAttaching: (username: string) => Promise<BoardCallResult<{ username: string }>>;
  /** Take that leave back, and any exemption with it. */
  disallowAttaching: (username: string) => Promise<BoardCallResult<{ username: string }>>;
  /** Exempt what the member attaches from approval, or stop exempting it. */
  exemptAttaching: (
    username: string,
    exempt: boolean
  ) => Promise<BoardCallResult<{ username: string }>>;
  markAnnouncementsRead: () => Promise<BoardCallResult>;
}

/**
 * The board's Server Actions as the components call them. A success
 * refreshes every board query on the page and resolves once they have, so a
 * component that waits shows the change the moment its pending state ends.
 * A refusal is returned as it came, for the component to show; a request
 * that never reached the server resolves to a failure, never a throw, as
 * {@link boardActionCalls} describes.
 *
 * @returns The actions; see {@link BoardActions}.
 */
export const useBoardActions = (): BoardActions => {
  const queryClient = useQueryClient();

  const run = async <T>(call: () => Promise<BoardCallResult<T>>): Promise<BoardCallResult<T>> => {
    const result = await call();
    if (result.success) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.board.all });
    }

    return result;
  };

  return {
    createTopic: (input) => run(() => calls.createTopic(input)),
    post: (input) => run(() => calls.post(input)),
    vote: (input) => run(() => calls.vote(input)),
    decide: (input) => run(() => calls.decide(input)),
    kick: (userId) => run(() => calls.kick({ userId })),
    allowAttaching: (username) => run(() => calls.allowAttaching({ username })),
    disallowAttaching: (username) => run(() => calls.disallowAttaching({ username })),
    exemptAttaching: (username, exempt) => run(() => calls.exemptAttaching({ username, exempt })),
    markAnnouncementsRead: () => run(() => calls.markAnnouncementsRead()),
  };
};
