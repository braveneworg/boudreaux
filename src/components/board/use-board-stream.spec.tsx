/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardStream,
  FakeEventSource,
  mountBoardStream,
  showTab,
  standInForBrowser,
  startTabBehind,
  STREAM_CLOSED,
} from '@/test-utils/board-stream-harness';

/**
 * When the board holds its event stream open. What it reads when the
 * stream speaks is in `use-board-stream-reads.spec.tsx`.
 */

/** Half a minute, and this tab's own half of another. */
const RETRY_MS = 45_000;

beforeEach(() => {
  standInForBrowser(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useBoardStream', () => {
  it('opens the board’s event stream', () => {
    mountBoardStream();

    expect(FakeEventSource.opened.map(({ url }) => url)).toEqual(['/api/board/events']);
  });

  it('closes the stream when the tab goes behind, as the board’s polling stops', () => {
    mountBoardStream();

    showTab('hidden');

    expect(boardStream().readyState).toBe(STREAM_CLOSED);
  });

  it('opens a new stream when the tab comes back', () => {
    mountBoardStream();
    showTab('hidden');

    showTab('visible');

    expect(FakeEventSource.opened).toHaveLength(2);
  });

  it('opens no stream for a board that loads behind another tab', () => {
    startTabBehind();

    mountBoardStream();

    expect(FakeEventSource.opened).toEqual([]);
  });

  it('opens no second stream while one is open', () => {
    mountBoardStream();
    boardStream().open();

    showTab('visible');

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('opens a new stream, when the tab is shown, in place of one the browser gave up', () => {
    mountBoardStream();
    boardStream().close();

    showTab('visible');

    expect(FakeEventSource.opened).toHaveLength(2);
  });

  it('tries a stream the server refused again after half a minute and its own part of another', () => {
    mountBoardStream();
    boardStream().refuse();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(2);
  });

  it('does not try a stream the server refused again any sooner', () => {
    mountBoardStream();
    boardStream().refuse();

    vi.advanceTimersByTime(RETRY_MS - 1);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('keeps trying a stream the server keeps refusing', () => {
    mountBoardStream();
    boardStream().refuse();
    vi.advanceTimersByTime(RETRY_MS);
    boardStream().refuse();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(3);
  });

  it('leaves a stream that was lost to the browser, which tries it again by itself', () => {
    mountBoardStream();
    boardStream().drop();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('tries again a stream the server refused when the browser, having lost it, came back', () => {
    mountBoardStream();
    boardStream().drop();
    vi.advanceTimersByTime(RETRY_MS);
    boardStream().refuse();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(2);
  });

  it('gives up trying a refused stream when the tab goes behind', () => {
    mountBoardStream();
    boardStream().refuse();
    showTab('hidden');

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('gives up trying a refused stream when the board leaves the page', () => {
    const { unmount } = mountBoardStream();
    boardStream().refuse();
    unmount();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('opens no stream after the board has left, though a refused one said twice that it failed', () => {
    const { unmount } = mountBoardStream();
    boardStream().refuse();
    boardStream().refuse();
    unmount();

    vi.advanceTimersByTime(RETRY_MS);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('closes the stream when the board leaves the page', () => {
    const { unmount } = mountBoardStream();

    unmount();

    expect(boardStream().readyState).toBe(STREAM_CLOSED);
  });

  it('stops listening for the tab when the board leaves the page', () => {
    const { unmount } = mountBoardStream();
    unmount();

    showTab('visible');

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('leaves the board to its polling in a browser with no event streams', () => {
    vi.stubGlobal('EventSource', undefined);

    expect(() => mountBoardStream()).not.toThrow();
  });
});
