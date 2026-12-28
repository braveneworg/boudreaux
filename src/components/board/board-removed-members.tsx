/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useHydrated } from '@/hooks/use-hydrated';
import type { BoardMemberRow } from '@/lib/types/domain/board';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardRemovedList } from './board-moderator-lists';
import { useBoardAction } from './use-board-action';

interface BoardRemovedMembersProps {
  /** Every member removed from the board, the most recently removed first. */
  removed: BoardMemberRow[];
}

/**
 * Where a moderator sees who was removed from the message board and lets
 * them back, which shows what they wrote again. The outcome, a refusal
 * included, is said in a toast.
 */
export const BoardRemovedMembers = ({ removed }: BoardRemovedMembersProps) => {
  const restore = useBoardAction(BOARD_ACTIONS.restore);
  const hydrated = useHydrated();

  return (
    // "false" in the server markup, "true" once the handlers are attached:
    // an E2E click must wait for it or the click is lost.
    <div data-hydrated={hydrated}>
      <BoardRemovedList
        removed={removed}
        isWorking={restore.busy}
        onRestore={({ userId, username }) =>
          void restore.run(
            { userId },
            { done: `${username ?? 'This member'} is back on the board.` }
          )
        }
      />
    </div>
  );
};
