/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { getZineAccentClass } from '@/components/ui/zine-panel';
import type { BoardTopicRow } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardPickLink } from './board-pick-link';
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
 * lighter tone. A press anywhere on it opens the topic, but for its category
 * and its tags, which lead to the topics that share them: the title's link
 * is stretched over the strip, and those lie over it. The reply count ends
 * the strip, in its bottom right corner: on the line of the topic tags, or
 * after the topic's age when it has none.
 */
export const BoardTopicListItem = ({ topic, open }: BoardTopicListItemProps) => {
  const { id, title, category, tags, accent, creator, replyCount, createdAt } = topic;
  const hasTags = tags.length > 0;
  const replyCountElement = (
    <span className="ml-auto whitespace-nowrap text-zinc-800">
      {boardReplyCountLabel(replyCount)}
    </span>
  );

  return (
    <li
      data-board-topic={id}
      className={cn(
        'relative isolate',
        open
          ? 'mt-2 mr-3.5 mb-3 ml-2 border-[3px] border-black bg-zinc-50 shadow-[5px_5px_0_0_var(--color-menu-item-pink-300)]'
          : cn('border-t border-black bg-(--card-accent-soft)', getZineAccentClass(accent))
      )}
    >
      <div className={cn('text-zinc-950', open ? 'px-3 pt-2.25 pb-2' : 'px-4 pt-2.75 pb-2.5')}>
        <BoardLink
          to={{ topicId: id }}
          current={open}
          className={cn(
            "block text-base leading-tight text-zinc-950 no-underline after:absolute after:inset-0 after:content-[''] hover:text-zinc-950 focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-[-3px] focus-visible:after:outline-black",
            open ? 'font-bold' : 'font-semibold'
          )}
        >
          {title}
        </BoardLink>
        <div className="mt-1.25 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] text-zinc-800">
          <BoardPickLink
            pick={{ kind: 'category', value: category }}
            className="aria-[current=true]:bg-menu-item-yellow-200 relative z-10 border border-black bg-zinc-50 px-1.5 hover:bg-zinc-200 aria-[current=true]:font-bold"
          />
          {creator?.username && <span>@{creator.username}</span>}
          {/* One box, so the age and a count beside it go to a new line together. */}
          <span className="ml-auto flex items-baseline gap-x-2">
            <BoardTime
              iso={createdAt}
              as="age"
              className="font-semibold whitespace-nowrap text-zinc-950"
            />
            {!hasTags && replyCountElement}
          </span>
        </div>
        {hasTags && (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[13px]">
            {tags.map((tag) => (
              <BoardPickLink
                key={tag}
                pick={{ kind: 'tag', value: tag }}
                className="aria-[current=true]:bg-menu-item-yellow-200 relative z-10 underline underline-offset-3 hover:decoration-2 aria-[current=true]:font-bold"
              />
            ))}
            {replyCountElement}
          </div>
        )}
      </div>
    </li>
  );
};
