/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { getZineAccentClass } from '@/components/ui/zine-panel';
import { boardCategoryLabel } from '@/lib/constants/board';
import type { BoardTopicRow } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardTime } from './board-time';
import { BoardLink } from './use-board-location';

interface BoardTopicListItemProps {
  topic: BoardTopicRow;
  /** Whether this is the topic the reader has open. */
  open: boolean;
}

/** "1 reply", "3 replies". */
export const boardReplyCountLabel = (count: number): string =>
  `${count} ${count === 1 ? 'reply' : 'replies'}`;

/**
 * One topic in the list. The open topic is a white card with a hard border
 * and an offset shadow; every other is a flush strip in its own accent's
 * lighter tone.
 */
export const BoardTopicListItem = ({ topic, open }: BoardTopicListItemProps) => {
  const { id, title, category, accent, creator, replyCount, createdAt } = topic;

  return (
    <li
      data-board-topic={id}
      className={cn(
        open
          ? 'mt-2 mr-3.5 mb-3 ml-2 border-[3px] border-black bg-zinc-50 shadow-[5px_5px_0_0_var(--color-menu-item-pink-300)]'
          : cn('border-t border-black bg-(--card-accent-soft)', getZineAccentClass(accent))
      )}
    >
      <BoardLink
        to={{ topicId: id }}
        current={open}
        className={cn(
          'block text-zinc-950 no-underline hover:text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-black',
          open ? 'px-3 pt-2.25 pb-2' : 'px-4 pt-2.75 pb-2.5'
        )}
      >
        <span className={cn('block text-base leading-tight', open ? 'font-bold' : 'font-semibold')}>
          {title}
        </span>
        <span className="mt-1.25 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] text-zinc-800">
          <span className="border border-black bg-zinc-50 px-1.5 text-zinc-950">
            {boardCategoryLabel(category)}
          </span>
          {creator?.username && <span>@{creator.username}</span>}
          <span className="ml-auto whitespace-nowrap">{boardReplyCountLabel(replyCount)}</span>
          <BoardTime
            iso={createdAt}
            as="age"
            className="font-semibold whitespace-nowrap text-zinc-950"
          />
        </span>
      </BoardLink>
    </li>
  );
};
