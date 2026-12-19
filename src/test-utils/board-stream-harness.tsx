/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';

import { useBoardStream } from '@/components/board/use-board-stream';

import { createQueryClient } from './create-query-wrapper';

/**
 * What the specs of `useBoardStream` share: the browser's event stream, the
 * tab in front or behind, and the hook mounted where its reads can be seen.
 */

/** `EventSource.CLOSED`: the stream is shut and is not tried again. */
export const STREAM_CLOSED = 2;
/** `EventSource.OPEN`. */
export const STREAM_OPEN = 1;
const STREAM_CONNECTING = 0;

type TabVisibility = 'visible' | 'hidden';

/** The browser's event stream, as far as the hook uses it. */
export class FakeEventSource {
  static readonly CLOSED = STREAM_CLOSED;
  /** Every stream opened since `standInForBrowser`, oldest first. */
  static opened: FakeEventSource[] = [];

  readyState = STREAM_CONNECTING;
  private readonly listeners = new Map<string, () => void>();

  constructor(readonly url: string) {
    FakeEventSource.opened.push(this);
  }

  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }

  close(): void {
    this.readyState = STREAM_CLOSED;
  }

  /** The server answers: the stream is open, for the first time or again. */
  open(): void {
    this.readyState = STREAM_OPEN;
    this.listeners.get('open')?.();
  }

  /** The server says the board changed. */
  change(): void {
    this.listeners.get('change')?.();
  }

  /** The server answers with an error: the browser shuts the stream for good. */
  refuse(): void {
    this.readyState = STREAM_CLOSED;
    this.listeners.get('error')?.();
  }

  /** The connection is lost: the browser says so and tries again by itself. */
  drop(): void {
    this.readyState = STREAM_CONNECTING;
    this.listeners.get('error')?.();
  }
}

/** The stream opened last. */
export const boardStream = (): FakeEventSource =>
  FakeEventSource.opened[FakeEventSource.opened.length - 1];

// Where the tab is. One getter, set up before each test, reads it, so no
// test leaves an answer behind for the next.
let tab: TabVisibility = 'visible';

/** Have the board load behind another tab: call before it is mounted. */
export const startTabBehind = (): void => {
  tab = 'hidden';
};

/** Put the tab in front or behind, and tell the page. */
export const showTab = (visibility: TabVisibility): void => {
  tab = visibility;
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

/**
 * Stand in for the browser before each test: a clock the test moves, event
 * streams it can watch, the tab in front, and a tab whose own part of each
 * wait is the one given. Call `vi.useRealTimers()` and
 * `vi.unstubAllGlobals()` after each.
 */
export const standInForBrowser = (ownPart: number): void => {
  tab = 'visible';
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => tab);
  vi.spyOn(Math, 'random').mockReturnValue(ownPart);
  FakeEventSource.opened = [];
};

/** The hook, mounted. */
interface MountedBoardStream {
  /** The key of each read asked for again, in order. */
  keysReadAgain: () => unknown[];
  /** Take the board off the page. */
  unmount: () => void;
}

export const mountBoardStream = (): MountedBoardStream => {
  const queryClient = createQueryClient();
  const readAgain = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { unmount } = renderHook(() => useBoardStream(), { wrapper });

  return {
    keysReadAgain: () => readAgain.mock.calls.map(([filters]) => filters?.queryKey),
    unmount,
  };
};
