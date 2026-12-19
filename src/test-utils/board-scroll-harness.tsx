/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, screen } from '@testing-library/react';

import { useBoardScroll } from '@/components/board/use-board-scroll';
import type { BoardScrollShown } from '@/lib/board/board-scroll';

/**
 * What the specs of `useBoardScroll` share: a list jsdom can measure, the
 * sizes a browser would report, and a component that uses the hook.
 */

// jsdom lays nothing out: the list's height and each row's place in it are
// given here. A row answers where it is on screen as a browser does: its
// place in the list, less how far the list is scrolled.
export const boardScrollLayout = { scrollHeight: 1000, clientHeight: 400 };

// The sizes a browser reports on its own: each observer's elements, and a
// way to report a change to all of them.
export const boardScrollWatching = {
  elements: [] as Element[],
  stopped: 0,
  report: [] as Array<() => void>,
};

class ResizeObserverStub {
  constructor(callback: () => void) {
    boardScrollWatching.report.push(callback);
  }

  observe(element: Element): void {
    boardScrollWatching.elements.push(element);
  }

  disconnect(): void {
    boardScrollWatching.stopped += 1;
  }
}

/** Report a change of size to every observer, as a browser does. */
export const reportBoardResize = (): void => {
  boardScrollWatching.report.forEach((report) => {
    report();
  });
};

export interface BoardScrollHarnessProps {
  shown: BoardScrollShown | null;
  lastId: string | null;
  /** Each row's id and how far down the list it sits. */
  rows: Array<[id: string, top: number]>;
}

export const BoardScrollHarness = ({ shown, lastId, rows }: BoardScrollHarnessProps) => {
  const { viewportRef, onScroll, onInteract } = useBoardScroll(shown, lastId);

  return (
    <div ref={viewportRef} onScroll={onScroll} data-testid="viewport">
      <div data-board-scroll-watch="" data-testid="header" />
      <div data-board-scroll-watch="" data-testid="messages">
        <button type="button" onClickCapture={onInteract}>
          1 reply
        </button>
      </div>
      {rows.map(([id, top]) => (
        <div key={id} data-board-message={id} data-top={top} />
      ))}
    </div>
  );
};

export const BOARD_SCROLL_SHOWN: BoardScrollShown = { topicId: 't1', firstId: 'm5', jumpToken: 0 };

/** A topic open on two messages, the list scrolled to its newest. */
export const BOARD_SCROLL_OPENED: BoardScrollHarnessProps = {
  shown: BOARD_SCROLL_SHOWN,
  lastId: 'm6',
  rows: [
    ['m5', 40],
    ['m6', 500],
  ],
};

export const boardScrollViewport = (): HTMLElement => screen.getByTestId('viewport');

/** Put the list at a place, and say so as a browser's scroll does. */
export const scrollBoardTo = (scrollTop: number): void => {
  boardScrollViewport().scrollTop = scrollTop;
  fireEvent.scroll(boardScrollViewport());
};

/** Give the spec file that calls it the measured list, fresh before each test. */
export const installBoardScrollLayout = (): void => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
    () => boardScrollLayout.scrollHeight
  );
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
    () => boardScrollLayout.clientHeight
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(
    this: HTMLElement
  ) {
    const scrolled = this.dataset.top === undefined ? 0 : (this.parentElement?.scrollTop ?? 0);

    return { top: Number(this.dataset.top ?? 0) - scrolled } as DOMRect;
  });

  beforeEach(() => {
    boardScrollLayout.scrollHeight = 1000;
    boardScrollLayout.clientHeight = 400;
    boardScrollWatching.elements = [];
    boardScrollWatching.report = [];
    boardScrollWatching.stopped = 0;
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
};
