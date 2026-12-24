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
  const allow = useBoardAction(BOARD_ACTIONS.allowAttaching);
  const stop = useBoardAction(BOARD_ACTIONS.disallowAttaching);
  const exempt = useBoardAction(BOARD_ACTIONS.exemptAttaching);
  const isWorking = allow.busy || stop.busy || exempt.busy;

  /** Let a member attach. Resolves to why not, in words for under the form's field, or `null`. */
  const letAttach = async (username: string): Promise<string | null> => {
    const result = await allow.run({ username });
    if (!result.success) {
      return result.error;
    }

    toast.success(`${username} can now attach.`);
    return null;
  };

  /** Say `done` once a change made from the list holds; its refusal has been said in a toast. */
  const sayOnceHeld = async (
    change: Promise<{ success: boolean }>,
    done: string
  ): Promise<void> => {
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
            sayOnceHeld(stop.run({ username }), `${username} can no longer attach.`)
          }
          onExempt={(username, exempted) =>
            void sayOnceHeld(
              exempt.run({ username, exempt: exempted }),
              exempted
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
          <BoardAttachingForm isWorking={isWorking} onAllow={letAttach} />
        </div>
      )}
      {inPlace}
    </BoardViewFrame>
  );
};
