/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useQueryClient } from '@tanstack/react-query';

import {
  createBoardTopicAction,
  markBoardAnnouncementsReadAction,
  postBoardMessageAction,
  voteBoardMessageAction,
} from '@/lib/actions/board-actions';
import {
  decideBoardMessageAction,
  kickBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import { queryKeys } from '@/lib/query-keys';
import type {
  BoardActionResult,
  BoardMessageView,
  BoardTopicRow,
  BoardVoteOutcome,
} from '@/lib/types/domain/board';
import type {
  BoardDecisionInput,
  BoardVoteInput,
  CreateBoardTopicInput,
  PostBoardMessageInput,
} from '@/lib/validation/board-schema';

/** What a failed request to the server is answered with: the action never ran or never answered. */
const UNREACHABLE: BoardActionResult<never> = {
  success: false,
  error: 'We could not reach the board. Check your connection and try again.',
  code: 'UNKNOWN',
};

/** Everything a reader can do on the board. Each resolves to the action's result and never throws. */
export interface BoardActions {
  createTopic: (input: CreateBoardTopicInput) => Promise<BoardActionResult<BoardTopicRow>>;
  post: (input: PostBoardMessageInput) => Promise<BoardActionResult<BoardMessageView>>;
  vote: (input: BoardVoteInput) => Promise<BoardActionResult<BoardVoteOutcome>>;
  decide: (input: BoardDecisionInput) => Promise<BoardActionResult<BoardMessageView>>;
  kick: (userId: string) => Promise<BoardActionResult<{ userId: string }>>;
  markAnnouncementsRead: () => Promise<BoardActionResult>;
}

/**
 * The board's Server Actions as the components call them. A success
 * refreshes every board query on the page and resolves once they have, so a
 * component that waits shows the change the moment its pending state ends.
 * A refusal is returned as it came, for the component to show; a request
 * that never reached the server resolves to a failure, never a throw.
 *
 * @returns The actions; see {@link BoardActions}.
 */
export const useBoardActions = (): BoardActions => {
  const queryClient = useQueryClient();

  const run = async <T>(
    call: () => Promise<BoardActionResult<T>>
  ): Promise<BoardActionResult<T>> => {
    try {
      const result = await call();
      if (result.success) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.board.all });
      }

      return result;
    } catch {
      return UNREACHABLE;
    }
  };

  return {
    createTopic: (input) => run(() => createBoardTopicAction(input)),
    post: (input) => run(() => postBoardMessageAction(input)),
    vote: (input) => run(() => voteBoardMessageAction(input)),
    decide: (input) => run(() => decideBoardMessageAction(input)),
    kick: (userId) => run(() => kickBoardMemberAction({ userId })),
    markAnnouncementsRead: () => run(() => markBoardAnnouncementsReadAction()),
  };
};
