/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextResponse } from 'next/server';

import { onBoardChange } from '@/lib/board/board-change-signal';
import { boardCaller, boardNotFound, boardReadRoute } from '@/lib/board/board-route';
import { BOARD_STREAM_HEARTBEAT_MS } from '@/lib/constants/board';

export const dynamic = 'force-dynamic';

const encoder = new TextEncoder();
const CONNECTED = encoder.encode(': connected\n\n');
// A browser does not deliver an event that has no data line, so the event
// carries an empty object: it says that the board changed, and nothing else.
const CHANGE = encoder.encode('event: change\ndata: {}\n\n');
const HEARTBEAT = encoder.encode(': still here\n\n');

/**
 * `no-transform` keeps the server's own compression from holding events
 * back to fill a buffer, and `X-Accel-Buffering` tells nginx the same.
 */
const STREAM_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  'X-Accel-Buffering': 'no',
} as const;

/**
 * A stream that sends one event for each change to the board, until the
 * browser hangs up or stops reading. Either may come first and the other
 * may follow, so the stream is ended once and closed only while open.
 */
const changeStream = (browserLeft: AbortSignal): ReadableStream<Uint8Array> => {
  let end = (): boolean => false;

  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      const stopListening = onBoardChange(() => controller.enqueue(CHANGE));
      const heartbeat = setInterval(() => controller.enqueue(HEARTBEAT), BOARD_STREAM_HEARTBEAT_MS);
      let isOpen = true;
      /** Stop sending. Answers whether the stream was still open. */
      end = () => {
        const wasOpen = isOpen;
        isOpen = false;
        stopListening();
        clearInterval(heartbeat);

        return wasOpen;
      };
      const close = (): void => {
        if (end()) {
          controller.close();
        }
      };
      browserLeft.addEventListener('abort', close, { once: true });
      controller.enqueue(CONNECTED);
      // A browser that left before the stream began sends no abort to hear.
      if (browserLeft.aborted) {
        close();
      }
    },
    cancel: () => {
      end();
    },
  });
};

/**
 * `GET /api/board/events`: a Server-Sent Events stream that tells a reader
 * when to read the board again. Each `change` event carries nothing; the
 * reader's page then asks for what it shows, and is answered by what that
 * reader may see. Open to guests, like the board; a banned account gets
 * the board's not found.
 *
 * A comment goes out every 25 seconds so that nginx, which gives this
 * route ninety seconds between writes, does not take a quiet stream for a
 * dead one.
 */
export const GET = boardReadRoute('Board changes', async ({ signal }) => {
  const caller = await boardCaller();

  return caller.banned
    ? boardNotFound()
    : new NextResponse(changeStream(signal), { headers: STREAM_HEADERS });
});
