/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, screen } from '@testing-library/react';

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

  unobserve(): void {}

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
  /** Each row's id and how far down the list it sits. */
  rows: Array<[id: string, top: number]>;
}

export const BoardScrollHarness = ({ shown, rows }: BoardScrollHarnessProps) => {
  const { viewportRef, onScroll, onInteract, missedId, goToNewest } = useBoardScroll(shown);

  return (
    <>
      {missedId !== null && (
        <button type="button" onClick={goToNewest}>{`Missed ${missedId}`}</button>
      )}
      <div ref={viewportRef} onScroll={onScroll} data-testid="viewport">
        <div data-board-scroll-watch="" data-testid="header" />
        <div data-board-scroll-watch="" data-testid="messages">
          <button type="button" onClickCapture={onInteract}>
            1 reply
          </button>
          <div
            contentEditable
            suppressContentEditableWarning
            tabIndex={0}
            role="textbox"
            aria-label="Reply"
          />
        </div>
        {rows.map(([id, top]) => (
          <div key={id} data-board-message={id} data-top={top} />
        ))}
      </div>
    </>
  );
};

export const BOARD_SCROLL_SHOWN: BoardScrollShown = {
  topicId: 't1',
  ids: ['m5', 'm6'],
  jumpToken: 0,
};

/** A topic open on two messages, the list scrolled to its newest. */
export const BOARD_SCROLL_OPENED: BoardScrollHarnessProps = {
  shown: BOARD_SCROLL_SHOWN,
  rows: [
    ['m5', 40],
    ['m6', 500],
  ],
};

/** The same topic once someone else's message has arrived under the others. */
export const BOARD_SCROLL_ARRIVED: BoardScrollHarnessProps = {
  ...BOARD_SCROLL_OPENED,
  shown: { ...BOARD_SCROLL_SHOWN, ids: ['m5', 'm6', 'm7'] },
};

export const boardScrollViewport = (): HTMLElement => screen.getByTestId('viewport');

/** Put the list at a place, and say so as a browser's scroll does. */
export const scrollBoardTo = (scrollTop: number): void => {
  boardScrollViewport().scrollTop = scrollTop;
  fireEvent.scroll(boardScrollViewport());
};

/** Let a smooth scroll run to its end: longer than any takes. */
export const finishBoardGlide = (): void => {
  act(() => {
    vi.advanceTimersByTime(1000);
  });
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
    // A row the spec gave no place, as in a real list, is at the end of it.
    if (this.dataset.boardMessage !== undefined && this.dataset.top === undefined) {
      const list = this.closest('[data-board-scroller]');

      return { top: boardScrollLayout.scrollHeight - (list?.scrollTop ?? 0) } as DOMRect;
    }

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
    // Only the browser's frames are driven by hand: a click waits on real timers.
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
};
