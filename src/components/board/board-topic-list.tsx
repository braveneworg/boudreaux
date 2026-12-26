/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { boardPickName } from '@/lib/board/board-pick';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import { boardTopicArrivals } from '@/lib/board/board-scroll';
import type { BoardTopicSort } from '@/lib/constants/board';

import { enterFromAbove } from './board-motion';
import { boardReadOnScreen } from './board-read';
import { BoardScrollArea } from './board-scroll-area';
import { BoardEmptyState, BoardLoadingRows } from './board-states';
import { BoardTopicListItem } from './board-topic-list-item';
import { useBoardArrivals } from './use-board-arrivals';

interface BoardTopicListProps {
  sort: BoardTopicSort;
  /** The term the list is narrowed to; empty lists every topic. */
  search: string;
  /** The tag or category the list is narrowed to; `null` lists every topic. */
  pick: BoardTopicPick | null;
  /** The topic the reader has open, marked in the list. */
  openTopicId: string | null;
}

/** What a list with no topics in it says, by what it was narrowed to. */
const EmptyTopicList = ({ search, pick }: Pick<BoardTopicListProps, 'search' | 'pick'>) => {
  if (search === '' && pick === null) {
    return (
      <BoardEmptyState title="No topics yet">Start the first one with Create.</BoardEmptyState>
    );
  }

  const named = pick && `${pick.kind === 'tag' ? 'tagged' : 'in'} ${boardPickName(pick)}`;
  const matching = search && `match “${search}”`;

  return (
    <BoardEmptyState title={['No topics', named, matching].filter(Boolean).join(' ')}>
      {pick === null
        ? 'Try a category, a tag, a title or @username.'
        : 'Show every topic again to look further.'}
    </BoardEmptyState>
  );
};

/**
 * The board's topic list: the topics it is asked for, in their order, a page at
 * a time as the reader scrolls, in a list that scrolls on its own. A topic
 * that has just been started slides down into it. It says
 * so when it is empty and when a search found nothing. What its read shows
 * while it loads, when it failed, and when a later read fails is
 * `boardReadOnScreen`'s to decide; its line goes under the list.
 */
export const BoardTopicList = ({ sort, search, pick, openTopicId }: BoardTopicListProps) => {
  const sentinel = useRef<HTMLLIElement>(null);
  const read = useInfiniteBoardTopicsQuery({ sort, search, pick });
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = read;
  const viewportRef = useRef<HTMLDivElement>(null);

  useInfiniteScroll(sentinel, {
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage: () => void fetchNextPage(),
  });

  useBoardArrivals({
    // A page more is not an arrival: under a tag, it may hold newer topics than the last.
    listKey: `${sort} ${search} ${data?.pages.length}`,
    rows: data?.pages.flatMap(({ rows }) => rows) ?? null,
    arrived: boardTopicArrivals,
    onArrive: (id) => {
      const list = viewportRef.current;
      const row = list?.querySelector(`[data-board-topic="${CSS.escape(id)}"]`);
      if (list && row instanceof HTMLElement) {
        enterFromAbove(row, list);
      }
    },
  });

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading topics', rows: 6 },
    failed: 'Topics did not load.',
    newOnes: 'topics',
    // Polled every thirty seconds, and read again when the board's stream says so.
    asksAgain: 'by itself',
    rows: ({ pages }) => {
      const topics = pages.flatMap(({ rows }) => rows);
      if (topics.length > 0) {
        return (
          <ul className="m-0 list-none p-0">
            {topics.map((topic) => (
              <BoardTopicListItem key={topic.id} topic={topic} open={topic.id === openTopicId} />
            ))}
            {/* Watched by the infinite scroll: the next page loads as it comes into view. */}
            <li ref={sentinel} aria-hidden={!isFetchingNextPage} className="border-t border-black">
              {isFetchingNextPage && <BoardLoadingRows label="Loading more topics" rows={1} />}
            </li>
          </ul>
        );
      }

      return <EmptyTopicList search={search} pick={pick} />;
    },
  });

  return (
    <>
      <BoardScrollArea viewportRef={viewportRef}>{inPlace}</BoardScrollArea>
      {/* Outside the list that scrolls, so it shows wherever the reader is in it. */}
      {line}
    </>
  );
};
