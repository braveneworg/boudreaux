/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { queryKeys } from '@/lib/query-keys';
import {
  boardStream,
  mountBoardStream,
  showTab,
  standInForBrowser,
  startTabBehind,
} from '@/test-utils/board-stream-harness';

/**
 * What the board reads again, and when: on a change the event stream tells
 * it of, and when it gets a stream back after a time without one. The
 * stream's own life is in `use-board-stream.spec.tsx`, and the spacing of
 * runs in `src/lib/utils/paced-run.spec.ts`.
 */

/** This tab's own wait before it reads: half of the one-second spread. */
const LAG_MS = 500;
/** The least time between two reads of the messages. */
const GAP_MS = 5_000;
/** The same for the topic lists: how often they poll. */
const TOPICS_GAP_MS = 30_000;

const MESSAGES = [
  queryKeys.board.messageLists(),
  queryKeys.board.replyLists(),
  queryKeys.board.held(),
];
const TOPICS = [queryKeys.board.topicLists(), queryKeys.board.openTopics()];
const ONE_ROUND = [...MESSAGES, ...TOPICS];

beforeEach(() => {
  standInForBrowser(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useBoardStream, told the board changed', () => {
  it('reads nothing again while the stream says nothing', () => {
    const { keysReadAgain } = mountBoardStream();

    vi.advanceTimersByTime(TOPICS_GAP_MS);

    expect(keysReadAgain()).toEqual([]);
  });

  it('waits its own part of a second before it reads, so the tabs of a room do not read at once', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().change();

    vi.advanceTimersByTime(LAG_MS - 1);

    expect(keysReadAgain()).toEqual([]);
  });

  it('reads the messages, threads, held queue, topic lists and open topic again after that wait', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().change();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });

  it('reads the messages again five seconds after a read, for a change in between', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().change();
    vi.advanceTimersByTime(LAG_MS);
    boardStream().change();

    vi.advanceTimersByTime(GAP_MS);

    expect(keysReadAgain()).toEqual([...ONE_ROUND, ...MESSAGES]);
  });

  it('holds the topic lists for thirty seconds after a read, as long as they wait to poll', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().change();
    vi.advanceTimersByTime(LAG_MS);
    boardStream().change();

    vi.advanceTimersByTime(TOPICS_GAP_MS - 1);

    expect(keysReadAgain()).toEqual([...ONE_ROUND, ...MESSAGES]);
  });

  it('reads the topic lists again thirty seconds after a read, for a change in between', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().change();
    vi.advanceTimersByTime(LAG_MS);
    boardStream().change();

    vi.advanceTimersByTime(TOPICS_GAP_MS);

    expect(keysReadAgain()).toEqual([...ONE_ROUND, ...MESSAGES, ...TOPICS]);
  });

  it('reads nothing, once the board has left the page, for a change it was waiting to read', () => {
    const { keysReadAgain, unmount } = mountBoardStream();
    boardStream().change();
    unmount();

    vi.advanceTimersByTime(LAG_MS + TOPICS_GAP_MS);

    expect(keysReadAgain()).toEqual([]);
  });

  it('reads nothing more, once the board has left the page, for a change it was holding', () => {
    const { keysReadAgain, unmount } = mountBoardStream();
    boardStream().change();
    vi.advanceTimersByTime(LAG_MS);
    boardStream().change();
    unmount();

    vi.advanceTimersByTime(TOPICS_GAP_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });
});

describe('useBoardStream, given a stream', () => {
  it('reads nothing when its first stream opens, the page having just read everything', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().open();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual([]);
  });

  it('reads again when a stream opens after the tab was behind, for what it did not hear', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().open();
    showTab('hidden');
    showTab('visible');
    boardStream().open();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });

  it('reads again when the browser gets back a stream it had lost', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().open();
    boardStream().drop();
    boardStream().open();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });

  it('reads again when a stream the server had refused opens at last', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().refuse();
    vi.advanceTimersByTime(45_000);
    boardStream().open();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });

  it('reads again when the first stream of a board that loaded behind another tab opens', () => {
    startTabBehind();
    const { keysReadAgain } = mountBoardStream();
    showTab('visible');
    boardStream().open();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });

  it('reads once when a stream it got back opens and says at once that the board changed', () => {
    const { keysReadAgain } = mountBoardStream();
    boardStream().open();
    boardStream().drop();
    boardStream().open();
    boardStream().change();

    vi.advanceTimersByTime(LAG_MS);

    expect(keysReadAgain()).toEqual(ONE_ROUND);
  });
});
