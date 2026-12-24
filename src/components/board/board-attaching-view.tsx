/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { toast } from 'sonner';

import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { toastBoardFailure } from './board-action-calls';
import { BoardAttachingForm } from './board-attaching-form';
import { BoardAttachingList } from './board-attaching-list';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { BoardViewFrame } from './board-view-frame';
import { useBoardActions } from './use-board-actions';

import type { BoardCallFailure, BoardCallResult } from './board-action-calls';

interface BoardAttachingViewProps {
  /** Who is looking and their counts; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic that was open before, which the back link returns to. */
  topicId: string | null;
}

/**
 * Where a moderator says which members can attach video and audio to a
 * message, and an admin exempts a member's attachments from approval.
 * Moderators and admins always can, and are not listed. Anyone else is
 * told it is not theirs to see, and nothing is read for them.
 */
export const BoardAttachingView = ({ viewerState, topicId }: BoardAttachingViewProps) => {
  const viewer = viewerState?.viewer ?? null;
  const isModerator = viewer?.isModerator === true;
  const read = useBoardAttachingQuery({ enabled: isModerator });
  const { allowAttaching, disallowAttaching, exemptAttaching } = useBoardActions();
  const [isWorking, setIsWorking] = useState(false);

  /** Run a change, say `done` once it holds, and answer its failure otherwise. */
  const run = async (
    change: () => Promise<BoardCallResult<unknown>>,
    done: string
  ): Promise<BoardCallFailure | null> => {
    setIsWorking(true);
    try {
      const result = await change();
      if (!result.success) {
        return result;
      }

      toast.success(done);
      return null;
    } finally {
      setIsWorking(false);
    }
  };

  /** Run a change made from the list, whose failure is said in a toast. */
  const runFromList = async (
    change: () => Promise<BoardCallResult<unknown>>,
    done: string
  ): Promise<void> => {
    const failure = await run(change, done);
    if (failure !== null) {
      toastBoardFailure(failure);
    }
  };

  const allow = async (username: string): Promise<string | null> => {
    const failure = await run(() => allowAttaching(username), `${username} can now attach.`);

    return failure && (failure.fieldErrors?.username?.at(0) ?? failure.error);
  };

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading who can attach', rows: 3 },
    failed: 'Who can attach did not load.',
    newOnes: 'changes to who can attach',
    // Read on no timer, and not by the board's stream: only when asked.
    asksAgain: 'on request',
    viewerKnown: viewerState !== undefined,
    // Nothing is read for anyone but a moderator.
    notAsked: isModerator ? undefined : (
      <p className="m-0 px-5 py-6 text-base text-zinc-950">
        Only moderators can see who can attach.
      </p>
    ),
    rows: (members) =>
      members.length === 0 ? (
        <BoardEmptyState title="No member can attach yet">
          Moderators and admins always can. Let a member who asks attach by their username.
        </BoardEmptyState>
      ) : (
        <BoardAttachingList
          members={members}
          isAdmin={viewer?.isAdmin === true}
          isWorking={isWorking}
          onStop={(username) =>
            runFromList(() => disallowAttaching(username), `${username} can no longer attach.`)
          }
          onExempt={(username, exempt) =>
            void runFromList(
              () => exemptAttaching(username, exempt),
              exempt
                ? `What ${username} attaches no longer waits for approval.`
                : `What ${username} attaches waits for approval again.`
            )
          }
        />
      ),
  });

  return (
    <BoardViewFrame
      title="Who can attach"
      topicId={topicId}
      note="A member here can attach video and audio to a message. It waits for a moderator’s approval unless an admin exempts them."
      foot={line}
    >
      {isModerator && (
        <div className="px-5 py-4">
          <BoardAttachingForm isWorking={isWorking} onAllow={allow} />
        </div>
      )}
      {inPlace}
    </BoardViewFrame>
  );
};
