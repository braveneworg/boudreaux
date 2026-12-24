/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardMessageResults } from './board-message-results';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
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
 * The messages on the board that match a search, each with a link to its
 * topic. The search covers every topic; it shows the first matches only,
 * and says how many there are when there are more. A blank search asks for
 * nothing, and says to type one.
 */
export const BoardSearchResults = ({ q, viewer, topicId }: BoardSearchResultsProps) => {
  const read = useBoardMessageSearchQuery(q);
  const { data } = read;

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Searching messages', rows: 3 },
    failed: 'The search did not run. Wait a moment and try again.',
    newOnes: 'matches',
    // Asked once per term and never polled: the route counts against the search limit.
    asksAgain: 'on request',
    notAsked:
      q === '' ? (
        <p className="m-0 px-5 py-6 text-base text-zinc-950">
          Type what to look for in the search above.
        </p>
      ) : undefined,
    rows: ({ rows }) =>
      rows.length === 0 ? (
        <BoardEmptyState title={`No messages match “${q}”`}>
          Try other words, or @username for everything a member wrote.
        </BoardEmptyState>
      ) : (
        <BoardMessageResults messages={rows} viewer={viewer} label="Search results" />
      ),
  });

  return (
    <BoardViewFrame
      title={titleFor(q)}
      topicId={topicId}
      note={
        data !== undefined && data.total > data.rows.length
          ? `Showing the first ${data.rows.length} of ${data.total} matches.`
          : undefined
      }
      foot={line}
    >
      {inPlace}
    </BoardViewFrame>
  );
};
