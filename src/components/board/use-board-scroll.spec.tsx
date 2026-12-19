/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render } from '@testing-library/react';

import {
  BOARD_SCROLL_OPENED as opened,
  BOARD_SCROLL_SHOWN as shown,
  BoardScrollHarness as Harness,
  boardScrollLayout as layout,
  boardScrollViewport as viewport,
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
