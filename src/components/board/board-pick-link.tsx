/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { X } from 'lucide-react';

import { boardPickName, isSameBoardPick } from '@/lib/board/board-pick';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import { cn } from '@/lib/utils';

import { BoardLink, useBoardLocation } from './use-board-location';

/** Every chip is at least 24px tall, and taller under a finger, so that it can be hit. */
const CHIP_CLASS =
  'inline-flex min-h-6 items-center text-zinc-950 no-underline hover:text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-black pointer-coarse:min-h-8';

interface BoardPickLinkProps {
  /** The tag or category the chip names. */
  pick: BoardTopicPick;
  className?: string;
}

/**
 * A topic's tag or category as a chip that narrows the topic list to the
 * topics that share it, in place of any tag or category picked before. What
 * is open stays open beside the list; where one column fits, the list shows.
 */
export const BoardPickLink = ({ pick, className }: BoardPickLinkProps) => {
  const { topicId, view, q, pick: picked } = useBoardLocation();
  const name = boardPickName(pick);

  return (
    <BoardLink
      to={{ topicId, view, q, pick, listFirst: true }}
      current={isSameBoardPick(pick, picked)}
      label={`${name}, show its topics`}
      className={cn(CHIP_CLASS, className)}
    >
      {name}
    </BoardLink>
  );
};

/**
 * Over a topic list that is narrowed to a tag or a category: which one, and
 * the way back to every topic. It stands where the choice of order does,
 * as a tag or a category brings its own order. `children` is what a
 * moderator can do to it.
 */
export const BoardPickBar = ({
  pick,
  children,
}: Pick<BoardPickLinkProps, 'pick'> & { children?: ReactNode }) => {
  const { topicId, view, q, listFirst } = useBoardLocation();
  const name = boardPickName(pick);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b-2 border-black px-4 pt-2.5 pb-3 text-sm text-zinc-950">
      <span>Showing only</span>
      <BoardLink
        to={{ topicId, view, q, listFirst, pick: null }}
        label={`${name}, show every topic again`}
        className={cn(
          CHIP_CLASS,
          'bg-menu-item-yellow-200 gap-1.5 border border-black px-2 font-bold hover:bg-zinc-50'
        )}
      >
        {name}
        <X aria-hidden="true" className="size-4" strokeWidth={2.5} />
      </BoardLink>
      {children}
    </div>
  );
};
