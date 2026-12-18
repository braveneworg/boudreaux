/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import { BOARD_SEARCH_LIMIT } from '@/lib/constants/board';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardMessageResults } from './board-message-results';
import { BoardEmptyState, BoardErrorState, BoardLoadingRows } from './board-states';
import { BoardViewFrame } from './board-view-frame';

interface BoardSearchResultsProps {
  /** What to look for, from the address: words, or @username for a member's messages. */
  q: string;
  viewer: BoardViewer | null;
  /** The topic that was open before, which the back link returns to. */
  topicId: string | null;
}

/** What the results are headed with: a member's name for an @ search, else the words. */
const titleFor = (q: string): string => {
  if (q === '') return 'Search messages';

  return q.startsWith('@') ? `Messages by ${q}` : `Messages matching “${q}”`;
};

/**
 * The messages on the board that match a search, newest first, each with a
 * link to its topic. The search covers every topic; it shows the first
 * matches only and says so when there may be more.
 */
export const BoardSearchResults = ({ q, viewer, topicId }: BoardSearchResultsProps) => {
  const { data, isPending, isError, refetch } = useBoardMessageSearchQuery(q);

  const body = (): ReactNode => {
    if (q === '') {
      return (
        <p className="m-0 px-5 py-6 text-base text-zinc-950">
          Type what to look for in the search above.
        </p>
      );
    }

    if (isPending) {
      return <BoardLoadingRows label="Searching messages" rows={3} />;
    }

    if (data === undefined || isError) {
      return (
        <BoardErrorState
          message="The search did not run. Wait a moment and try again."
          onRetry={() => void refetch()}
        />
      );
    }

    return data.length === 0 ? (
      <BoardEmptyState title={`No messages match “${q}”`}>
        Try other words, or @username for everything a member wrote.
      </BoardEmptyState>
    ) : (
      <BoardMessageResults messages={data} viewer={viewer} label="Search results" />
    );
  };

  return (
    <BoardViewFrame
      title={titleFor(q)}
      topicId={topicId}
      note={
        (data?.length ?? 0) >= BOARD_SEARCH_LIMIT
          ? `Showing the first ${BOARD_SEARCH_LIMIT} matches.`
          : undefined
      }
    >
      {body()}
    </BoardViewFrame>
  );
};
