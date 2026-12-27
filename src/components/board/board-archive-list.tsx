/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';

import { useInfiniteBoardArchiveQuery } from '@/hooks/queries/use-infinite-board-archive-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';

import { BoardArchiveSlip } from './board-archive-slip';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState, BoardLoadingRows } from './board-states';

interface BoardArchiveListProps {
  /** The term the list is narrowed to; empty lists everything. */
  search: string;
  onRestored: () => void;
}

/** What a list with nothing in it says, by whether it was searched. */
const EmptyArchive = ({ search }: Pick<BoardArchiveListProps, 'search'>) =>
  search === '' ? (
    <BoardEmptyState title="No topics or messages in the archive" className="px-0">
      A topic or message a moderator deletes comes here, and can be restored.
    </BoardEmptyState>
  ) : (
    <BoardEmptyState title={`No topics or messages match “${search}”`} className="px-0">
      Try a topic’s title, words from a message, or @username.
    </BoardEmptyState>
  );

/** The archived topics and messages, the last deleted first, a page at a time as the reader scrolls. */
export const BoardArchiveList = ({ search, onRestored }: BoardArchiveListProps) => {
  const sentinel = useRef<HTMLLIElement>(null);
  const read = useInfiniteBoardArchiveQuery(search);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = read;

  useInfiniteScroll(sentinel, {
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage: () => void fetchNextPage(),
  });

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading the archive', rows: 4 },
    failed: 'The archive did not load.',
    newOnes: 'changes to the archive',
    // Read on no timer: only when asked, and after something is restored here.
    asksAgain: 'on request',
    className: 'px-0',
    rows: ({ pages }) => {
      const rows = pages.flatMap((page) => page.rows);

      return rows.length === 0 ? (
        <EmptyArchive search={search} />
      ) : (
        <ol aria-label="Archived topics and messages" className="m-0 list-none space-y-4 p-0">
          {rows.map((row) => (
            <li key={row.id}>
              <BoardArchiveSlip row={row} onRestored={onRestored} />
            </li>
          ))}
          {/* Watched by the infinite scroll: the next page loads as it comes into view. */}
          <li ref={sentinel} aria-hidden={!isFetchingNextPage}>
            {isFetchingNextPage && <BoardLoadingRows label="Loading more" rows={1} />}
          </li>
        </ol>
      );
    },
  });

  return (
    <>
      {inPlace}
      {line}
    </>
  );
};
