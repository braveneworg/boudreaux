/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';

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

interface HarnessProps {
  shown: BoardScrollShown | null;
  lastId: string | null;
  /** Each row's id and how far down the list it sits. */
  rows: Array<[id: string, top: number]>;
}

const Harness = ({ shown, lastId, rows }: HarnessProps) => {
  const { viewportRef, onScroll } = useBoardScroll(shown, lastId);

  return (
    <div ref={viewportRef} onScroll={onScroll} data-testid="viewport">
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
});
