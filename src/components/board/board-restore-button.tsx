/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { Undo2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { BoardArchiveSubject } from '@/lib/types/domain/board-archive';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';

interface BoardRestoreButtonProps {
  /** What the button puts back on the board. */
  subject: BoardArchiveSubject;
  /** The button's accessible name: "Restore the tag #flexi". */
  label: string;
  /**
   * Told once it was answered and the archive has been read again. The button
   * is off meanwhile, and gone with its row if anyone restored it, so it has
   * lost the focus either way.
   */
  onSettled: () => void;
}

/** Puts back what a moderator deleted. It undoes nothing for good, so it does not ask first. */
export const BoardRestoreButton = ({ subject, label, onSettled }: BoardRestoreButtonProps) => {
  const restore = useBoardAction(BOARD_ACTIONS.restoreArchived);

  const putBack = async (): Promise<void> => {
    await restore.run(subject, { done: 'Restored to the board.' });
    onSettled();
  };

  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      aria-busy={restore.busy}
      disabled={restore.busy}
      onClick={() => void putBack()}
      className="shadow-zine-sm h-10 shrink-0 gap-1.5 border-2 border-black bg-black px-3.5 font-bold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
    >
      <Undo2 aria-hidden="true" className="size-4" strokeWidth={2.5} />
      Restore
    </Button>
  );
};
