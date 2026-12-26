/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import {
  BOARD_AMBIENT_REFRESH_MS,
  BOARD_STREAM_PATH,
  BOARD_STREAM_READ_GAP_MS,
  BOARD_STREAM_READ_SPREAD_MS,
  BOARD_STREAM_RETRY_MS,
} from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import { pacedRun } from '@/lib/utils/paced-run';

/**
 * What a change to the board may have altered for a reader, and the least
 * time between two reads of each. Only what is on screen is fetched.
 *
 * The messages (the open topic's, the open threads' and a moderator's
 * queue) are what the stream is for. The topic lists and the open topic,
 * whose description may just have been approved, are read no oftener than
 * they poll, so a board that keeps changing costs its readers nothing more
 * for them. The reader's counts keep to their own polling, and the
 * announcements are read when they are opened.
 */
const READ_ON_A_CHANGE = [
  {
    queryKeys: [
      queryKeys.board.messageLists(),
      queryKeys.board.replyLists(),
      queryKeys.board.held(),
    ],
    gapMs: BOARD_STREAM_READ_GAP_MS,
  },
  {
    queryKeys: [queryKeys.board.topicLists(), queryKeys.board.openTopics()],
    gapMs: BOARD_AMBIENT_REFRESH_MS,
  },
] as const;

/** The board's event stream, and the two things the page does with it. */
interface HeldStream {
  /** Open the stream if the tab is in front and it is not open; close it if the tab is behind. */
  follow: () => void;
  /** Close the stream and give up trying it again. */
  hangUp: () => void;
}

/**
 * Hold the board's event stream open while the tab is in front, as the
 * polling runs, and ask for a read on each change it tells of.
 *
 * A stream that opens after a time without one also asks for a read, for
 * the changes that went unheard: the tab was behind, the connection was
 * lost, the server refused. The first stream of a page that has just
 * loaded does not; the page has only now read everything.
 *
 * The browser tries a stream it lost again by itself. One the server
 * answered with an error it shuts for good, and nginx answers so while the
 * app restarts in a deploy and at an address's limit of open streams. That
 * one is tried again after `retryMs`, for as long as the tab is in front.
 */
const holdStream = (readAgain: () => void, retryMs: number): HeldStream => {
  let stream: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let hasGoneUnheard = false;

  const hangUp = (): void => {
    if (retry !== null) {
      clearTimeout(retry);
    }
    retry = null;
    stream?.close();
    stream = null;
  };

  const follow = (): void => {
    if (document.visibilityState !== 'visible') {
      hangUp();
      hasGoneUnheard = true;
      return;
    }
    if (stream !== null && stream.readyState !== EventSource.CLOSED) {
      return;
    }
    hangUp();
    const opened = new EventSource(BOARD_STREAM_PATH);
    opened.addEventListener('change', readAgain);
    // Every opening but a fresh page's first follows a time unheard.
    opened.addEventListener('open', () => {
      if (hasGoneUnheard) {
        readAgain();
      }
    });
    // A stream this page closed says nothing more, so an error from a
    // closed one is the browser giving it up.
    opened.addEventListener('error', () => {
      hasGoneUnheard = true;
      if (opened.readyState === EventSource.CLOSED && retry === null) {
        retry = setTimeout(follow, retryMs);
      }
    });
    stream = opened;
  };

  return { follow, hangUp };
};

/**
 * Keeps the board current as others write. While the tab is in front it
 * holds the board's event stream open, and reads the board's messages, topic
 * lists and open topic again when the server says something changed, and when it
 * gets the stream back after a time without it: within a second on a quiet
 * board, and paced on a busy one. The event says only that something
 * changed; what this reader may see is decided by the reads.
 *
 * The board's polling goes on underneath, unchanged, and is what a reader
 * has when the stream is not: a browser with no event streams, a stream
 * the server is refusing, a change signalled by a process that does not
 * hold this stream.
 *
 * Call it once, where the board is mounted.
 */
export const useBoardStream = (): void => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      return;
    }

    // Every open board hears a change, and loses its stream in a deploy, in
    // the same instant as the rest. Each takes a part of its own of the
    // time to wait, so that a room behind one address does not spend that
    // address's burst of requests in one go.
    const ownPart = Math.random();
    const lagMs = ownPart * BOARD_STREAM_READ_SPREAD_MS;
    const reads = READ_ON_A_CHANGE.map(({ queryKeys: changed, gapMs }) =>
      pacedRun(
        () => {
          changed.forEach((queryKey) => {
            void queryClient.invalidateQueries({ queryKey });
          });
        },
        { lagMs, gapMs }
      )
    );
    const { follow, hangUp } = holdStream(
      () => reads.forEach(({ ask }) => ask()),
      BOARD_STREAM_RETRY_MS * (1 + ownPart)
    );

    follow();
    document.addEventListener('visibilitychange', follow);

    return () => {
      document.removeEventListener('visibilitychange', follow);
      hangUp();
      reads.forEach(({ stop }) => stop());
    };
  }, [queryClient]);
};
