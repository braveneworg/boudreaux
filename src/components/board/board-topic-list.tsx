/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import type { BoardTopicSort } from '@/lib/constants/board';

import { BoardEmptyState, BoardErrorState, BoardLoadingRows } from './board-states';
import { BoardTopicListItem } from './board-topic-list-item';

interface BoardTopicListProps {
  sort: BoardTopicSort;
  /** The term the list is narrowed to; empty lists every topic. */
  search: string;
  /** The topic the reader has open, marked in the list. */
  openTopicId: string | null;
}

/**
 * The board's topic list: every listed topic in the chosen order, a page at
 * a time as the reader scrolls. It says so when it is loading, when it is
 * empty, when a search found nothing and when it could not be read; a
 * refresh that fails leaves the topics already shown in place.
 */
export const BoardTopicList = ({ sort, search, openTopicId }: BoardTopicListProps) => {
  const sentinel = useRef<HTMLLIElement>(null);
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } =
    useInfiniteBoardTopicsQuery({ sort, search });

  useInfiniteScroll(sentinel, {
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage: () => void fetchNextPage(),
  });

  if (isPending) {
    return <BoardLoadingRows label="Loading topics" rows={6} />;
  }

  const topics = data?.pages.flatMap(({ rows }) => rows) ?? [];
  if (isError && topics.length === 0) {
    return <BoardErrorState message="Topics did not load." onRetry={() => void refetch()} />;
  }

  if (topics.length === 0) {
    return search === '' ? (
      <BoardEmptyState title="No topics yet">Start the first one with Create.</BoardEmptyState>
    ) : (
      <BoardEmptyState title={`No topics match “${search}”`}>
        Try a category, a tag, a title or @username.
      </BoardEmptyState>
    );
  }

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
};
