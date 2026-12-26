/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { toast } from 'sonner';

import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardAttachingForm } from './board-attaching-form';
import { BoardAttachingList } from './board-attaching-list';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { BoardViewFrame } from './board-view-frame';
import { useBoardAction } from './use-board-action';

import type { BoardActionAnswer } from './board-action-entries';

interface BoardAttachingViewProps {
  /** Who is looking and their counts; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic that was open before, which the back link returns to. */
  topicId: string | null;
}

/**
 * Where a moderator says which members can attach video and audio to a
 * message, and an admin makes a member a super user, whose uploads are not
 * held for approval.
 * Moderators and admins always can, and are not listed. Anyone else is
 * told it is not theirs to see, and nothing is read for them.
 */
export const BoardAttachingView = ({ viewerState, topicId }: BoardAttachingViewProps) => {
  const viewer = viewerState?.viewer ?? null;
  const isModerator = viewer?.isModerator === true;
  const read = useBoardAttachingQuery({ enabled: isModerator });
  const allowAttaching = useBoardAction(BOARD_ACTIONS.allowAttaching);
  const disallowAttaching = useBoardAction(BOARD_ACTIONS.disallowAttaching);
  const exemptAttaching = useBoardAction(BOARD_ACTIONS.exemptAttaching);
  const isWorking = allowAttaching.busy || disallowAttaching.busy || exemptAttaching.busy;

  /**
   * Let a member attach. Resolves to why not, in words for under the form's
   * field, or `null`. The change is said here and not by the run: this view
   * says it once the list shows it, which is after the board is read again.
   */
  const letAttach = async (username: string): Promise<string | null> => {
    const result = await allowAttaching.run({ username });
    if (!result.success) {
      return result.error;
    }

    toast.success(`${username} can now attach.`);
    return null;
  };

  /** Say a change made from the list once the list shows it; its refusal has been said in a toast. */
  const sayOnceRead = async (change: Promise<BoardActionAnswer>, done: string): Promise<void> => {
    const { success } = await change;
    if (success) {
      toast.success(done);
    }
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
            sayOnceRead(disallowAttaching.run({ username }), `${username} can no longer attach.`)
          }
          onExempt={(username, exempted) =>
            void sayOnceRead(
              exemptAttaching.run({ username, exempt: exempted }),
              exempted
                ? `${username} is now a super user. What they upload no longer waits.`
                : `${username} is no longer a super user. What they upload waits for approval.`
            )
          }
        />
      ),
  });

  return (
    <BoardViewFrame
      title="Who can attach"
      topicId={topicId}
      note="A member here can attach video and audio to a message. It waits for a moderator’s approval unless they are a super user, who can also post pictures without waiting."
      foot={line}
    >
      {isModerator && (
        <div className="px-5 py-4">
          <BoardAttachingForm isWorking={isWorking} onAllow={letAttach} />
        </div>
      )}
      {inPlace}
    </BoardViewFrame>
  );
};
