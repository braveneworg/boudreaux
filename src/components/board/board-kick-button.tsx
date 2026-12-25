/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { UserX } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import type { BoardAuthor } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BOARD_ACTIONS } from './board-action-entries';
import { BoardConfirm, removalQuestion } from './board-confirm';
import { useBoardAction } from './use-board-action';

interface BoardKickButtonProps {
  /** The member the button removes. */
  author: BoardAuthor;
  className?: string;
}

/**
 * A moderator's button on a message that removes its author from the board.
 * It asks first: the removal hides everything the member wrote. The outcome,
 * a refusal included, is said in a toast.
 */
export const BoardKickButton = ({ author, className }: BoardKickButtonProps) => {
  const kick = useBoardAction(BOARD_ACTIONS.kick);
  const name = author.username ?? 'this member';

  const remove = async (): Promise<void> => {
    const result = await kick.run({ userId: author.id });
    // Said here and not by the run: by now the board has been read again, and the member's messages are gone.
    if (result.success) {
      toast.success(`${name} was removed from the board.`);
    }
  };

  return (
    <BoardConfirm
      {...removalQuestion(name)}
      trigger={
        <Button
          type="button"
          variant="ghost"
          aria-label={`Kick ${name} from the board`}
          className={cn(
            'size-8 border border-black bg-zinc-50 p-0 text-zinc-950 hover:bg-zinc-200',
            className
          )}
        >
          <UserX aria-hidden="true" className="size-4" />
        </Button>
      }
      onConfirm={remove}
    />
  );
};
