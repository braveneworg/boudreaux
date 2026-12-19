// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { signalBoardChange } from '@/lib/board/board-change-signal';
import { loggers } from '@/lib/utils/logger';

import { GET } from './route';

vi.mock('server-only', () => ({}));

// The real `withRateLimit` runs; only the limiters behind it are stubbed.
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardReadLimiter: { check: vi.fn() },
  BOARD_READ_LIMIT: 120,
  searchLimiter: { check: vi.fn() },
  SEARCH_LIMIT: 15,
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: {
    board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    http: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const HEARTBEAT_MS = 25_000;
const decoder = new TextDecoder();
const hangUps: AbortController[] = [];

/** Open the stream as a browser would, and hang up when the test ends. */
const open = async (): Promise<Response> => {
  const hangUp = new AbortController();
  hangUps.push(hangUp);
  const request = new NextRequest('http://localhost:3000/api/board/events', {
    signal: hangUp.signal,
  });

  return GET(request, { params: Promise.resolve({}) });
};

/** Read the stream's next chunk as text. */
const next = async (reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> => {
  const { value } = await reader.read();

  return decoder.decode(value);
};

/** Open the stream and read past the line that says it is connected. */
const listening = async (): Promise<ReadableStreamDefaultReader<Uint8Array>> => {
  const response = await open();
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error('The stream has no body');
  }
  await next(reader);

  return reader;
};

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  vi.mocked(auth).mockReset();
  vi.mocked(auth).mockResolvedValue(null);
});

afterEach(() => {
  hangUps.splice(0).forEach((hangUp) => hangUp.abort());
  vi.useRealTimers();
});

describe('GET /api/board/events', () => {
  it('answers a guest with an event stream', async () => {
    const response = await open();

    expect([response.status, response.headers.get('Content-Type')]).toEqual([
      200,
      'text/event-stream; charset=utf-8',
    ]);
  });

  it('asks every proxy on the way to pass each event on at once, unchanged', async () => {
    const response = await open();

    expect([
      response.headers.get('Cache-Control'),
      response.headers.get('X-Accel-Buffering'),
    ]).toEqual(['no-cache, no-transform', 'no']);
  });

  it('says at once that it is connected, so the browser need not wait for a change', async () => {
    const response = await open();
    const reader = response.body?.getReader();

    await expect(reader?.read().then(({ value }) => decoder.decode(value))).resolves.toBe(
      ': connected\n\n'
    );
  });

  it('sends an event that carries nothing when the board changes', async () => {
    const reader = await listening();

    signalBoardChange();

    await expect(next(reader)).resolves.toBe('event: change\ndata: {}\n\n');
  });

  it('sends a comment every 25 seconds, so no proxy takes the quiet stream for dead', async () => {
    vi.useFakeTimers();
    const reader = await listening();

    vi.advanceTimersByTime(HEARTBEAT_MS);

    await expect(next(reader)).resolves.toBe(': still here\n\n');
  });

  it('ends the stream when the browser hangs up', async () => {
    const reader = await listening();

    hangUps[0].abort();

    await expect(reader.read()).resolves.toEqual({ done: true, value: undefined });
  });

  it('ends at once a stream whose browser had hung up before it began', async () => {
    const gone = new AbortController();
    gone.abort();
    const request = new NextRequest('http://localhost:3000/api/board/events', {
      signal: gone.signal,
    });

    const response = await GET(request, { params: Promise.resolve({}) });
    const reader = response.body?.getReader();
    await reader?.read();

    await expect(reader?.read()).resolves.toEqual({ done: true, value: undefined });
  });

  // A listener left behind writes to a stream that is shut, which throws;
  // the signal notes each listener that throws.
  it('stops listening for changes when the browser hangs up', async () => {
    const reader = await listening();
    hangUps[0].abort();
    await reader.read();

    signalBoardChange();

    expect(loggers.board.warn).not.toHaveBeenCalled();
  });

  it('stops listening for changes when the reader gives the stream up', async () => {
    const reader = await listening();
    await reader.cancel();

    signalBoardChange();

    expect(loggers.board.warn).not.toHaveBeenCalled();
  });

  it('stops its timer when the browser hangs up', async () => {
    vi.useFakeTimers();
    const reader = await listening();

    hangUps[0].abort();
    await reader.read();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops its timer when the reader gives the stream up', async () => {
    vi.useFakeTimers();
    const reader = await listening();

    await reader.cancel();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes the stream once when the browser hangs up after the reader gave it up', async () => {
    const reader = await listening();
    await reader.cancel();
    // Closing a shut stream throws inside the abort listener, where no
    // caller can catch it: Node reports it as an uncaught exception.
    const uncaught: unknown[] = [];
    const note = (error: unknown): void => {
      uncaught.push(error);
    };
    process.on('uncaughtException', note);

    hangUps[0].abort();
    await new Promise((resolve) => setImmediate(resolve));
    process.off('uncaughtException', note);

    expect(uncaught).toEqual([]);
  });

  it('answers a banned account as not found, like the rest of the board', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await open();

    expect(response.status).toBe(404);
  });
});
