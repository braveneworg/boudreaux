/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardScrollShown } from '@/lib/board/board-scroll';

import { useBoardScroll } from './use-board-scroll';

// jsdom lays nothing out: the list's height and each row's place in it are
// given here. A row answers where it is on screen as a browser does: its
// place in the list, less how far the list is scrolled.
const layout = { scrollHeight: 1000, clientHeight: 400 };

vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
  () => layout.scrollHeight
);
vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
  () => layout.clientHeight
);
vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(
  this: HTMLElement
) {
  const scrolled = this.dataset.top === undefined ? 0 : (this.parentElement?.scrollTop ?? 0);

  return { top: Number(this.dataset.top ?? 0) - scrolled } as DOMRect;
});

// The sizes a browser reports on its own: each observer's elements, and a
// way to report a change to all of them.
const watching = { elements: [] as Element[], stopped: 0, report: [] as Array<() => void> };

class ResizeObserverStub {
  constructor(callback: () => void) {
    watching.report.push(callback);
  }

  observe(element: Element): void {
    watching.elements.push(element);
  }

  disconnect(): void {
    watching.stopped += 1;
  }
}

const resize = (): void => {
  watching.report.forEach((report) => {
    report();
  });
};

interface HarnessProps {
  shown: BoardScrollShown | null;
  lastId: string | null;
  /** Each row's id and how far down the list it sits. */
  rows: Array<[id: string, top: number]>;
}

const Harness = ({ shown, lastId, rows }: HarnessProps) => {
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

const shown: BoardScrollShown = { topicId: 't1', firstId: 'm5', jumpToken: 0 };
const opened: HarnessProps = {
  shown,
  lastId: 'm6',
  rows: [
    ['m5', 40],
    ['m6', 500],
  ],
};

const viewport = (): HTMLElement => screen.getByTestId('viewport');

const scrollUpTo = (scrollTop: number): void => {
  viewport().scrollTop = scrollTop;
  fireEvent.scroll(viewport());
};

beforeEach(() => {
  layout.scrollHeight = 1000;
  layout.clientHeight = 400;
  watching.elements = [];
  watching.report = [];
  watching.stopped = 0;
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useBoardScroll', () => {
  it('opens a topic at its newest message', () => {
    render(<Harness {...opened} />);

    expect(viewport().scrollTop).toBe(600);
  });

  it('keeps the same message in view when older ones load above it', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(10);

    layout.scrollHeight = 1320;
    rerender(
      <Harness
        shown={{ ...shown, firstId: 'm1' }}
        lastId="m6"
        rows={[
          ['m1', 40],
          ['m5', 360],
          ['m6', 820],
        ]}
      />
    );

    expect(viewport().scrollTop).toBe(330);
  });

  it('follows a new message when the reader is at the bottom', () => {
    const { rerender } = render(<Harness {...opened} />);

    layout.scrollHeight = 1200;
    rerender(<Harness {...opened} lastId="m7" />);

    expect(viewport().scrollTop).toBe(800);
  });

  it('leaves a reader who scrolled up where they are when a new message arrives', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    layout.scrollHeight = 1200;
    rerender(<Harness {...opened} lastId="m7" />);

    expect(viewport().scrollTop).toBe(100);
  });

  it('brings a reader who scrolled up down to their own post', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    layout.scrollHeight = 1200;
    rerender(<Harness {...opened} shown={{ ...shown, jumpToken: 1 }} lastId="m7" />);

    expect(viewport().scrollTop).toBe(800);
  });

  it('opens the next topic at its newest message, wherever the last one was left', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    rerender(
      <Harness shown={{ ...shown, topicId: 't2', firstId: 'n1' }} lastId="n2" rows={[['n1', 40]]} />
    );

    expect(viewport().scrollTop).toBe(600);
  });
  describe('when the list changes size under its reader', () => {
    it('keeps a reader at the newest message there', () => {
      render(<Harness {...opened} />);

      // A web font arrived, and the messages wrapped onto more lines.
      layout.scrollHeight = 1060;
      resize();

      expect(viewport().scrollTop).toBe(660);
    });

    it('keeps them there when the window gets shorter', () => {
      render(<Harness {...opened} />);

      layout.clientHeight = 300;
      resize();

      expect(viewport().scrollTop).toBe(700);
    });

    it('leaves a reader who scrolled up where they are', () => {
      render(<Harness {...opened} />);
      scrollUpTo(100);

      layout.scrollHeight = 1060;
      resize();

      expect(viewport().scrollTop).toBe(100);
    });

    it('is not taken for a reader who scrolled away when the growth sets off a scroll event first', () => {
      render(<Harness {...opened} />);

      // A browser reports the scroll the hook made after the page has grown,
      // and before it reports the growth.
      layout.scrollHeight = 1160;
      fireEvent.scroll(viewport());
      resize();

      expect(viewport().scrollTop).toBe(760);
    });

    it('takes a reader who scrolled down, but not to the bottom, as still reading above it', () => {
      render(<Harness {...opened} />);
      scrollUpTo(100);
      scrollUpTo(300);

      layout.scrollHeight = 1060;
      resize();

      expect(viewport().scrollTop).toBe(300);
    });

    it('watches the list, what heads it and its messages', () => {
      render(<Harness {...opened} />);

      expect(watching.elements).toEqual([
        viewport(),
        screen.getByTestId('header'),
        screen.getByTestId('messages'),
      ]);
    });

    it('stops watching when the list goes away', () => {
      const { unmount } = render(<Harness {...opened} />);

      unmount();

      expect(watching.stopped).toBe(1);
    });
  });

  describe('when the reader opens a thread from the bottom of the list', () => {
    const openThread = async (): Promise<void> => {
      await userEvent.click(screen.getByRole('button', { name: '1 reply' }));
      // The thread opened under its message, and the list grew by it.
      layout.scrollHeight = 1300;
      resize();
    };

    it('leaves them on the message they opened, not at the bottom', async () => {
      render(<Harness {...opened} />);

      await openThread();

      expect(viewport().scrollTop).toBe(600);
    });

    it('no longer follows a new message: they are reading the thread', async () => {
      const { rerender } = render(<Harness {...opened} />);
      await openThread();

      layout.scrollHeight = 1500;
      rerender(<Harness {...opened} lastId="m7" />);

      expect(viewport().scrollTop).toBe(600);
    });

    it('follows new messages again once they scroll back to the bottom', async () => {
      const { rerender } = render(<Harness {...opened} />);
      await openThread();
      scrollUpTo(900);

      layout.scrollHeight = 1500;
      rerender(<Harness {...opened} lastId="m7" />);

      expect(viewport().scrollTop).toBe(1100);
    });

    it('still follows when what they did made the list no longer', async () => {
      const { rerender } = render(<Harness {...opened} />);
      // A vote: a click in a message that changes nothing's size.
      await userEvent.click(screen.getByRole('button', { name: '1 reply' }));
      resize();

      layout.scrollHeight = 1200;
      rerender(<Harness {...opened} lastId="m7" />);

      expect(viewport().scrollTop).toBe(800);
    });
  });
});
