/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  LOADING_THINGS,
  OFFLINE,
  readThings,
  readThingsAgain,
  renderBoardReadPane,
  renderReadThenFailed,
  startBoardRead,
  THINGS_FAILED,
  THINGS_NOT_LOADING,
  tryAgainButton,
} from '@/test-utils/board-read-harness';
import type { Things } from '@/test-utils/board-read-harness';

// The module's truth table, proved once through its interface, on a real
// query: the specs of the views that use it prove their rows and their
// words, and nothing of what a read shows when. What a read that fails
// after one that answered shows is in `board-read-failed-later.spec.tsx`.

beforeEach(() => {
  startBoardRead();
});

describe('boardReadOnScreen', () => {
  it('shows the loading rows, under the view’s label, until a read answers', () => {
    readThings.mockReturnValueOnce(new Promise<Things>(() => undefined));

    renderBoardReadPane();

    expect(screen.getByRole('status', { name: LOADING_THINGS })).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows the view’s rows for what was read, and says nothing else', async () => {
    readThings.mockResolvedValueOnce(['one', 'two']);

    renderBoardReadPane();

    expect(await screen.findAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('when the read fails with nothing ever read', () => {
    it('says so in the view’s place, as an alert, with a way to ask again', async () => {
      readThings.mockRejectedValueOnce(OFFLINE);

      renderBoardReadPane();

      expect(await screen.findByRole('alert')).toHaveTextContent(THINGS_FAILED);
      expect(tryAgainButton()).toBeEnabled();
    });

    it('has no line: there is nothing for one to sit beside', async () => {
      readThings.mockRejectedValueOnce(OFFLINE);

      renderBoardReadPane();
      await screen.findByRole('alert');

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('asks again on a press, and shows the loading rows while it does', async () => {
      const second = Promise.withResolvers<Things>();
      readThings.mockRejectedValueOnce(OFFLINE).mockReturnValueOnce(second.promise);
      renderBoardReadPane();

      await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

      // The loading rows stand where the button was, so it takes no second press.
      expect(await screen.findByRole('status', { name: LOADING_THINGS })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(readThings).toHaveBeenCalledTimes(2);
      second.resolve(['one']);
      expect(await screen.findByRole('listitem')).toHaveTextContent('one');
    });
  });

  describe('in a view that is not a pane', () => {
    // A thread sits inside a message: it has the message's padding, and no pane's edge.
    it('gives the loading rows the view’s own spacing', () => {
      readThings.mockReturnValueOnce(new Promise<Things>(() => undefined));

      renderBoardReadPane({ className: 'p-0' });

      expect(screen.getByRole('status', { name: LOADING_THINGS })).toHaveClass('p-0');
    });

    it('gives the failure the view’s own spacing', async () => {
      readThings.mockRejectedValueOnce(OFFLINE);

      renderBoardReadPane({ className: 'p-0' });

      expect((await screen.findByRole('alert')).parentElement).toHaveClass('p-0');
    });

    it('draws the line the way the view asks', async () => {
      await renderReadThenFailed(['one'], { lineClassName: 'border' });

      expect(screen.getByRole('status').parentElement).toHaveClass('border');
    });
  });

  describe('when the read is not asked for', () => {
    const REFUSAL = 'Only moderators can see the things.';

    it('shows the loading rows while who is reading is not known yet, and reads nothing', () => {
      renderBoardReadPane({ viewerKnown: false });

      expect(screen.getByRole('status', { name: LOADING_THINGS })).toBeInTheDocument();
      expect(readThings).not.toHaveBeenCalled();
    });

    it('refuses nobody before it knows who is reading', () => {
      renderBoardReadPane({ viewerKnown: false, notAsked: <p>{REFUSAL}</p> });

      expect(screen.getByRole('status', { name: LOADING_THINGS })).toBeInTheDocument();
      expect(screen.queryByText(REFUSAL)).not.toBeInTheDocument();
    });

    it('shows the loading rows, and nothing read before, once who is reading is not known', async () => {
      readThings.mockResolvedValueOnce(['one']);
      const { rerenderPane } = renderBoardReadPane();
      await screen.findByRole('listitem');

      rerenderPane({ viewerKnown: false });

      expect(screen.getByRole('status', { name: LOADING_THINGS })).toBeInTheDocument();
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    });

    it('shows what the view says in the read’s place', () => {
      renderBoardReadPane({ notAsked: <p>{REFUSAL}</p> });

      expect(screen.getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows neither the rows nor the line of a read made before it stopped being asked for', async () => {
      readThings.mockResolvedValueOnce(['one']).mockRejectedValueOnce(OFFLINE);
      const { rerenderPane } = renderBoardReadPane();
      await screen.findByRole('listitem');
      await readThingsAgain();
      expect(await screen.findByRole('status')).toHaveTextContent(THINGS_NOT_LOADING);

      rerenderPane({ notAsked: <p>{REFUSAL}</p> });

      expect(screen.getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });
});
