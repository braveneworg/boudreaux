/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { boardTakePartRefusal } from '@/lib/board/board-take-part';
import type { BoardVoteValue } from '@/lib/constants/board';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { toastBoardFailure } from './board-action-calls';
import { useBoardActions } from './use-board-actions';

interface BoardVoteButtonsProps {
  message: Pick<BoardMessageView, 'id' | 'upCount' | 'downCount' | 'myVote'>;
  /** The reader; a guest is told to sign in when they press a vote. */
  viewer: BoardViewer | null;
}

const VOTE_CLASS =
  'h-7.5 gap-1.5 border-2 border-black bg-zinc-50 px-2 text-sm font-semibold text-zinc-950 tabular-nums hover:bg-(--card-accent-soft) aria-pressed:bg-(--card-accent-soft) aria-pressed:shadow-zine-ink';

/**
 * A message's thumbs up and thumbs down, each with its count. One vote per
 * reader: pressing the vote already held takes it back, pressing the other
 * one switches it.
 */
export const BoardVoteButtons = ({ message, viewer }: BoardVoteButtonsProps) => {
  const { vote } = useBoardActions();
  const [casting, setCasting] = useState(false);
  const { id, upCount, downCount, myVote } = message;

  const cast = async (value: BoardVoteValue): Promise<void> => {
    const refusal = boardTakePartRefusal(viewer);
    if (refusal !== null) {
      toast.message(refusal.message);
      return;
    }
    // Not disabled while a vote is on its way: a disabled button drops the focus.
    if (casting) return;

    setCasting(true);
    const result = await vote({ messageId: id, value });
    setCasting(false);
    if (!result.success) {
      toastBoardFailure(result);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        aria-label={`Thumbs up, ${upCount}`}
        aria-pressed={myVote === 1}
        className={VOTE_CLASS}
        onClick={() => void cast(1)}
      >
        <ThumbsUp aria-hidden="true" className="size-3.5" />
        {upCount}
      </Button>
      <Button
        type="button"
        variant="ghost"
        aria-label={`Thumbs down, ${downCount}`}
        aria-pressed={myVote === -1}
        className={VOTE_CLASS}
        onClick={() => void cast(-1)}
      >
        <ThumbsDown aria-hidden="true" className="size-3.5" />
        {downCount}
      </Button>
    </>
  );
};
