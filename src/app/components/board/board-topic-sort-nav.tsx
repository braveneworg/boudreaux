/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { BOARD_TOPIC_SORT_OPTIONS } from '@/lib/constants/board';
import type { BoardTopicSort } from '@/lib/constants/board';
import { cn } from '@/lib/utils';

interface BoardTopicSortNavProps {
  /** The order the list is in. */
  sort: BoardTopicSort;
  onSortChange: (sort: BoardTopicSort) => void;
}

/** The inline choice of the topic list's order: Trending, Most recent, Oldest. */
export const BoardTopicSortNav = ({ sort, onSortChange }: BoardTopicSortNavProps) => (
  <nav
    aria-label="Sort topics"
    className="flex flex-wrap items-center gap-2.5 border-b-2 border-black px-4 pt-2.5 pb-3 text-sm"
  >
    {BOARD_TOPIC_SORT_OPTIONS.map(({ value, label }, index) => (
      <span key={value} className="flex items-center gap-2.5">
        {index > 0 && <span aria-hidden="true" className="size-1.5 rotate-45 bg-black" />}
        <button
          type="button"
          aria-pressed={sort === value}
          onClick={() => onSortChange(value)}
          className={cn(
            'text-zinc-950',
            sort === value
              ? 'bg-menu-item-yellow-200 px-1.5 font-bold'
              : 'underline underline-offset-4 hover:text-zinc-600'
          )}
        >
          {label}
        </button>
      </span>
    ))}
  </nav>
);
