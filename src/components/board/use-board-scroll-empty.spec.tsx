/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render } from '@testing-library/react';

import {
  BOARD_SCROLL_SHOWN as shown,
  BoardScrollHarness as Harness,
  boardScrollLayout as layout,
  boardScrollViewport as viewport,
  finishBoardGlide,
  installBoardScrollLayout,
  reportBoardResize,
} from '@/test-utils/board-scroll-harness';

// The same hook as `use-board-scroll.spec.tsx`, for a topic nobody has
// written in: only what heads the messages is there to be read.
installBoardScrollLayout();

describe('useBoardScroll, in a topic with no messages', () => {
  it('leaves a topic with no messages at its top, so what it is for is read from its start', () => {
    render(<Harness shown={{ ...shown, ids: [] }} rows={[]} />);

    // The picture in its description loaded.
    layout.scrollHeight = 1400;
    reportBoardResize();

    expect(viewport().scrollTop).toBe(0);
  });

  it('takes a reader of a topic with no messages to its first, smoothly', () => {
    const { rerender } = render(<Harness shown={{ ...shown, ids: [] }} rows={[]} />);
    rerender(<Harness shown={{ ...shown, ids: ['m1'] }} rows={[['m1', 900]]} />);

    finishBoardGlide();

    expect(viewport().scrollTop).toBe(600);
  });
});
