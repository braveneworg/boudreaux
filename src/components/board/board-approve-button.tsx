/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { BoardAuthor } from '@/lib/types/domain/board';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardConfirm } from './board-confirm';
import { useBoardAction } from './use-board-action';

interface BoardApproveButtonProps {
  /** What the moderator is asked: "Approve this message?". */
  question: string;
  disabled: boolean;
  messageId: string;
  /**
   * The author, when what they posted lets the moderator make them a super
   * user; `null` when it does not.
   */
  superUserToBe: BoardAuthor | null;
  /** Approves the message. Resolves to whether it was. */
  onApprove: () => Promise<boolean>;
}

/**
 * A moderator's yes to a held message. When the message carries a picture,
 * video or audio, the same yes can make its author a super user (ADR-0039):
 * nothing they upload waits for approval again. That is done only once the
 * message is approved, and is said on its own, since either may fail.
 */
export const BoardApproveButton = ({
  question,
  disabled,
  messageId,
  superUserToBe,
  onApprove,
}: BoardApproveButtonProps) => {
  const switchId = useId();
  const makeSuperUser = useBoardAction(BOARD_ACTIONS.makeSuperUser);
  const [makesSuperUser, setMakesSuperUser] = useState(false);
  const name = superUserToBe?.username ?? 'this member';

  const approve = async (): Promise<void> => {
    const isApproved = await onApprove();
    if (isApproved && makesSuperUser && superUserToBe !== null) {
      await makeSuperUser.run(
        { messageId },
        { done: `${name} is now a super user. What they upload no longer waits.` }
      );
    }
  };

  return (
    <BoardConfirm
      trigger={
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          className="h-8.5 border-2 border-black bg-black px-4 text-sm font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
        >
          Approve
        </Button>
      }
      title={question}
      description="Everyone on the board will be able to see it."
      confirmLabel="Approve"
      onConfirm={approve}
    >
      {superUserToBe !== null && (
        <div className="flex items-start gap-3 border-2 border-black bg-zinc-50 p-3">
          <Switch
            id={switchId}
            checked={makesSuperUser}
            onCheckedChange={setMakesSuperUser}
            aria-describedby={`${switchId}-help`}
            className="mt-0.5"
          />
          <div className="min-w-0 text-sm">
            <label htmlFor={switchId} className="font-semibold break-words">
              Make {name} a super user
            </label>
            <p id={`${switchId}-help`} className="m-0 mt-0.5 text-zinc-700">
              They can post pictures, video and audio from now on without waiting for approval.
            </p>
          </div>
        </div>
      )}
    </BoardConfirm>
  );
};
