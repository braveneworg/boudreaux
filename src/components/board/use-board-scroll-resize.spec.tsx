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
  boardScrollWatching as watching,
  finishBoardGlide,
  installBoardScrollLayout,
  reportBoardResize as resize,
  scrollBoardTo as scrollUpTo,
} from '@/test-utils/board-scroll-harness';

// The same hook as `use-board-scroll.spec.tsx`, for what happens when the
// list changes size without a new message: a font arrives, a thread opens.
installBoardScrollLayout();

describe('useBoardScroll', () => {
  describe('when the list changes size under its reader', () => {
    it('keeps a reader at the newest message there', () => {
      render(<Harness {...opened} />);

      // A web font arrived, and the messages wrapped onto more lines.
      layout.scrollHeight = 1060;
      resize();

      expect(viewport().scrollTop).toBe(660);
    });

    it('leaves a topic with no messages at its top, so what it is for is read from its start', () => {
      render(<Harness shown={{ ...shown, ids: [] }} rows={[]} />);

      // The picture in its description loaded.
      layout.scrollHeight = 1400;
      resize();

      expect(viewport().scrollTop).toBe(0);
    });

    it('keeps them there when the window gets shorter', () => {
      render(<Harness {...opened} />);

      layout.clientHeight = 300;
      resize();

      expect(viewport().scrollTop).toBe(700);
    });

    it.each([
      ['on a message, when what heads them grew', 510, 710],
      ['on what heads the messages, when it grew', 20, 20],
    ])('keeps a reader who scrolled up %s', (_where, from, to) => {
      const { rerender } = render(<Harness {...opened} />);
      scrollUpTo(from - 100);
      scrollUpTo(from);
      layout.scrollHeight = 1300;
      const rows: typeof opened.rows = [
        ['m5', 240],
        ['m6', 700],
      ];
      // The same messages, further down: only a change of size tells of it.
      rerender(<Harness {...opened} rows={rows} />);

      resize();

      expect(viewport().scrollTop).toBe(to);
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
      rerender(<Harness {...arrived} />);
      finishBoardGlide();

      expect(viewport().scrollTop).toBe(600);
    });

    it('follows new messages again once they scroll back to the bottom', async () => {
      const { rerender } = render(<Harness {...opened} />);
      await openThread();
      scrollUpTo(900);

      layout.scrollHeight = 1500;
      rerender(<Harness {...arrived} />);
      finishBoardGlide();

      expect(viewport().scrollTop).toBe(1100);
    });

    it('still follows when what they did made the list no longer', async () => {
      const { rerender } = render(<Harness {...opened} />);
      // A vote: a click in a message that changes nothing's size.
      await userEvent.click(screen.getByRole('button', { name: '1 reply' }));
      resize();

      layout.scrollHeight = 1200;
      rerender(<Harness {...arrived} />);
      finishBoardGlide();

      expect(viewport().scrollTop).toBe(800);
    });
  });
});
