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
  reportBoardResize,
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

  // Thirty messages are read at a time: one more, and the oldest is read no longer.
  describe('when the oldest message goes as a new one comes', () => {
    const slid: typeof arrived = {
      shown: { ...shown, ids: ['m6', 'm7'] },
      rows: [
        ['m6', 40],
        ['m7', 500],
      ],
    };

    it('takes the reader to the new one from the message they were reading', () => {
      const { rerender } = render(<Harness {...opened} />);
      scrollUpTo(560);

      rerender(<Harness {...slid} />);

      expect(viewport().scrollTop).toBe(100);
      finishBoardGlide();
      expect(viewport().scrollTop).toBe(488);
    });

    it('keeps the message in view of a reader who is writing, and says what they missed', () => {
      const { rerender } = render(<Harness {...opened} />);
      scrollUpTo(560);
      screen.getByRole('textbox', { name: 'Reply' }).focus();

      rerender(<Harness {...slid} />);
      finishBoardGlide();

      expect(viewport().scrollTop).toBe(100);
      expect(screen.getByRole('button', { name: 'Missed m7' })).toBeInTheDocument();
    });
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

  it.each([
    ['a mouse', fireEvent.pointerDown, fireEvent.pointerUp],
    ['a finger', fireEvent.touchStart, fireEvent.touchEnd],
  ] as const)('does not move a list its reader holds with %s', (_what, press, letGo) => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(100);

    press(viewport());
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);
    finishBoardGlide();
    expect(viewport().scrollTop).toBe(100);
    expect(screen.getByRole('button', { name: 'Missed m7' })).toBeInTheDocument();

    letGo(document);
    layout.scrollHeight = 1400;
    rerender(<Harness {...arrived} shown={{ ...shown, ids: ['m5', 'm6', 'm7', 'm8'] }} />);
    finishBoardGlide();
    expect(viewport().scrollTop).toBe(1000);
  });

  it('goes on to a new message when older ones load on the way', () => {
    const { rerender } = render(<Harness {...opened} />);
    scrollUpTo(10);
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);

    layout.scrollHeight = 1500;
    rerender(<Harness {...arrived} shown={{ ...shown, ids: ['m1', 'm5', 'm6', 'm7'] }} />);
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(1100);
  });

  it('does not move a held list from its bottom either, as it grows', () => {
    const { rerender } = render(<Harness {...opened} />);

    fireEvent.pointerDown(viewport(), { button: 0 });
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);
    reportBoardResize();

    expect(viewport().scrollTop).toBe(600);
    fireEvent.pointerUp(document);
  });

  it('does not take a press of another button for a hold, whose release may never be told', () => {
    const { rerender } = render(<Harness {...opened} />);

    fireEvent.pointerDown(viewport(), { button: 2 });
    layout.scrollHeight = 1200;
    rerender(<Harness {...arrived} />);
    finishBoardGlide();

    expect(viewport().scrollTop).toBe(800);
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
