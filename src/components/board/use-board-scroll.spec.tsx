/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  BOARD_SCROLL_ARRIVED as arrived,
  BOARD_SCROLL_OPENED as opened,
  BOARD_SCROLL_SHOWN as shown,
  BoardScrollHarness as Harness,
  boardScrollLayout as layout,
  boardScrollViewport as viewport,
  finishBoardGlide,
  installBoardScrollLayout,
  scrollBoardTo as scrollUpTo,
} from '@/test-utils/board-scroll-harness';

installBoardScrollLayout();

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
        shown={{ ...shown, ids: ['m1', 'm5', 'm6'] }}
        rows={[
          ['m1', 40],
          ['m5', 360],
          ['m6', 820],
        ]}
      />
    );

    expect(viewport().scrollTop).toBe(330);
  });

  it.each([
    ['at the bottom', 600],
    ['reading further up', 100],
  ])('takes a reader %s to a new message, smoothly', (_where, from) => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(from);

    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);

    // Not there yet: the reader sees the list move.
    expect(viewport().scrollTop).toBe(from);
    finishBoardGlide();
    expect(viewport().scrollTop).toBe(800);
  });

  it('goes to a new message at once for a reader who asked for less motion', () => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const { rerender } = render(<Harness {...opened} />);

    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);

    expect(viewport().scrollTop).toBe(800);
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  });

  it('takes in what the list grows by while it is on its way', () => {
    const { rerender } = render(<Harness {...opened} />);
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);

    layout.scrollHeight = 1400;
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(1000);
  });

  it('shows a message longer than the list from its top', () => {
    const { rerender } = render(<Harness {...opened} />);

    layout.scrollHeight = 1700;
    rerender(
      <Harness
        {...arrived}
        rows={[
          ['m5', 0],
          ['m6', 500],
          ['m7', 1000],
        ]}
      />
    );
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(988);
  });

  it('stops where it is when the reader scrolls for themselves', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);

    fireEvent.wheel(viewport());
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(100);
  });

  it('leaves a reader who is writing a reply where they are, and says what they missed', async () => {
    const { rerender } = render(<Harness {...opened} />);
    screen.getByRole('textbox', { name: 'Reply' }).focus();

    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(600);
    await userEvent.click(screen.getByRole('button', { name: 'Missed m7' }));
    finishBoardGlide();
    expect(viewport().scrollTop).toBe(800);
    expect(screen.queryByRole('button', { name: 'Missed m7' })).not.toBeInTheDocument();
  });

  it('brings a reader who scrolled up down to their own post', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} shown={{ ...shown, ids: ['m5', 'm6', 'm7'], jumpToken: 1 }} />);
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(800);
  });

  it('opens the next topic at its newest message, wherever the last one was left', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    rerender(
      <Harness shown={{ ...shown, topicId: 't2', ids: ['n1', 'n2'] }} rows={[['n1', 40]]} />
    );

    expect(viewport().scrollTop).toBe(600);
  });
});
