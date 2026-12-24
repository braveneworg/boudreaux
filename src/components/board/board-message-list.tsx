/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { useBoardPostedCount } from './board-composer';
import { BoardMessageItem } from './board-message-item';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { useBoardScroll } from './use-board-scroll';

interface BoardMessageListProps {
  /** The open topic. */
  topicId: string;
  viewer: BoardViewer | null;
  /** The usernames a reply field's mention button offers. */
  mentionNames: string[];
  /**
   * What heads the messages, inside the list that scrolls: the topic's
   * header. It scrolls with them unless it makes itself stick.
   */
  header?: ReactNode;
  className?: string;
}

interface MessageRowsProps {
  messages: BoardMessageView[];
  viewer: BoardViewer | null;
  mentionNames: string[];
  /** Watched by the infinite scroll: earlier messages load as it comes into view. */
  sentinel: RefObject<HTMLDivElement | null>;
  /** Whether earlier messages exist that are not loaded yet. */
  hasEarlier: boolean;
  isLoadingEarlier: boolean;
  /** Told of a click or a key press inside a message. */
  onInteract: () => void;
}

/** The messages, under the line that says earlier ones are loading or that there are none. */
const MessageRows = ({
  messages,
  viewer,
  mentionNames,
  sentinel,
  hasEarlier,
  isLoadingEarlier,
  onInteract,
}: MessageRowsProps) => (
  <>
    {hasEarlier ? (
      // Its height never changes, so the messages under it do not move when
      // the loading line appears.
      <div ref={sentinel} className="flex h-10 items-center px-5">
        {isLoadingEarlier && (
          <p
            role="status"
            aria-label="Loading earlier messages"
            className="m-0 text-sm text-zinc-700"
          >
            Loading earlier messages…
          </p>
        )}
      </div>
    ) : (
      <p className="m-0 px-5 pt-4 text-sm text-zinc-700">This is the start of the topic.</p>
    )}
    <ol
      aria-label="Messages"
      data-board-scroll-watch=""
      onClickCapture={onInteract}
      onKeyDownCapture={onInteract}
      className="m-0 list-none space-y-5 px-5 py-4"
    >
      {messages.map((message) => (
        <li key={message.id} data-board-message={message.id}>
          <BoardMessageItem message={message} viewer={viewer} mentionNames={mentionNames} />
        </li>
      ))}
    </ol>
  </>
);

/**
 * An open topic's messages, oldest first with the newest at the bottom, in
 * a list that scrolls on its own, under whatever heads them. It opens at the
 * newest message and loads
 * earlier ones as the reader scrolls up, holding the message they were on
 * in place. It says nobody has written yet when that is so. What its read
 * shows while it loads, when it failed, and when a later read fails is
 * `boardReadOnScreen`'s to decide; its line goes under the list.
 */
export const BoardMessageList = ({
  topicId,
  viewer,
  mentionNames,
  header,
  className,
}: BoardMessageListProps) => {
  const sentinel = useRef<HTMLDivElement>(null);
  // How many messages the reader has posted here: a new value scrolls the list to the newest.
  const jumpToken = useBoardPostedCount(topicId);
  const read = useInfiniteBoardMessagesQuery(topicId);
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = read;
  // The query holds the newest page first; each page is oldest first inside.
  const messages = [...(data?.pages ?? [])].reverse().flatMap(({ rows }) => rows);
  const firstId = messages[0]?.id ?? null;
  const { viewportRef, onScroll, onInteract } = useBoardScroll(
    firstId === null ? null : { topicId, firstId, jumpToken },
    messages.at(-1)?.id ?? null
  );

  useInfiniteScroll(sentinel, {
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage: () => void fetchNextPage(),
  });

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading messages', rows: 4 },
    failed: 'Messages did not load.',
    newOnes: 'messages',
    // Polled every ten seconds, and read again when the board's stream says so.
    asksAgain: 'by itself',
    rows: () =>
      messages.length > 0 ? (
        <MessageRows
          messages={messages}
          viewer={viewer}
          mentionNames={mentionNames}
          sentinel={sentinel}
          hasEarlier={hasNextPage}
          isLoadingEarlier={isFetchingNextPage}
          onInteract={onInteract}
        />
      ) : (
        <BoardEmptyState title="No messages yet">Write the first one below.</BoardEmptyState>
      ),
  });

  return (
    <>
      {/* The browser's own scroll anchoring is off: the hook places the list itself. */}
      <div
        ref={viewportRef}
        onScroll={onScroll}
        className={cn('min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]', className)}
      >
        {header}
        {inPlace}
      </div>
      {/* Outside the list that scrolls, so it shows wherever the reader is in it. */}
      {line}
    </>
  );
};
