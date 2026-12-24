/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  OFFLINE,
  readThings,
  renderReadThenFailed,
  startBoardRead,
  startReadingThingsAgain,
  THINGS_NOT_LOADING,
  tryAgainButton,
} from '@/test-utils/board-read-harness';
import type { Things } from '@/test-utils/board-read-harness';

// The rest of the module's truth table: what was read stays, and one line
// says new things are not loading. The other cases are in `board-read.spec.tsx`.

beforeEach(() => {
  startBoardRead();
});

describe('boardReadOnScreen, when a read fails after one that answered', () => {
  it('keeps the rows that were read, and says in a line that new ones are not loading', async () => {
    await renderReadThenFailed(['one']);

    expect(screen.getByRole('listitem')).toHaveTextContent('one');
    expect(screen.getByRole('status')).toHaveTextContent(THINGS_NOT_LOADING);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the empty state of a read that answered with nothing', async () => {
    await renderReadThenFailed([]);

    expect(screen.getByText('No things yet')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(THINGS_NOT_LOADING);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps what a read that answered null shows: null is an answer', async () => {
    await renderReadThenFailed(null);

    expect(screen.getByText('The thing is gone')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(THINGS_NOT_LOADING);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hands the view the line apart from its rows, to place outside what scrolls', async () => {
    await renderReadThenFailed(['one']);

    expect(screen.getByTestId('scrolls')).not.toContainElement(screen.getByRole('status'));
  });

  it('says it is trying again where the read asks again by itself, and offers no button', async () => {
    await renderReadThenFailed(['one'], { asksAgain: 'by itself' });

    expect(screen.getByRole('status')).toHaveTextContent(`${THINGS_NOT_LOADING} Trying again.`);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('promises no other try where the read asks again only on request: it has a button for one', async () => {
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });

    // The whole of what the line says: nothing of trying again by itself.
    expect(screen.getByRole('status').textContent).toBe(THINGS_NOT_LOADING);
    expect(tryAgainButton()).toBeEnabled();
  });

  it('keeps the button out of the line’s status, so pressing it announces nothing', async () => {
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });

    expect(screen.getByRole('status')).not.toContainElement(tryAgainButton());
  });

  it('marks the button busy while the read it asked for is in flight, and takes no second press', async () => {
    const third = Promise.withResolvers<Things>();
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });
    readThings.mockReturnValueOnce(third.promise);

    await userEvent.click(tryAgainButton());
    await waitFor(() => expect(tryAgainButton()).toBeDisabled());
    await userEvent.click(tryAgainButton());

    expect(tryAgainButton()).toHaveAttribute('aria-busy', 'true');
    // The first read, the one that failed, and one for the first press.
    expect(readThings).toHaveBeenCalledTimes(3);
    await act(async () => third.resolve(['one']));
  });

  it('takes a press again once the read it asked for has failed too', async () => {
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });
    readThings.mockRejectedValueOnce(OFFLINE);

    await userEvent.click(tryAgainButton());
    await waitFor(() => expect(readThings).toHaveBeenCalledTimes(3));

    await waitFor(() => expect(tryAgainButton()).toBeEnabled());
    expect(tryAgainButton()).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(THINGS_NOT_LOADING);
  });

  it('drops the line once a read answers', async () => {
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });
    readThings.mockResolvedValueOnce(['one', 'two']);

    await userEvent.click(tryAgainButton());

    expect(await screen.findAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('keeps the one line through each further read that fails, so it is announced once', async () => {
    // With the button, so the spec can tell when the pane has drawn a read in flight.
    await renderReadThenFailed(['one'], { asksAgain: 'on request' });
    const line = screen.getByRole('status');
    const inFlight = Promise.withResolvers<Things>();
    readThings.mockReturnValueOnce(inFlight.promise);

    // Read again with nobody pressing, as a poll would.
    startReadingThingsAgain();
    await waitFor(() => expect(tryAgainButton()).toBeDisabled());
    const whileInFlight = screen.getByRole('status');
    await act(async () => inFlight.reject(OFFLINE));
    await waitFor(() => expect(tryAgainButton()).toBeEnabled());

    // The same element, not one like it: a screen reader hears no change.
    expect(whileInFlight).toBe(line);
    expect(screen.getByRole('status')).toBe(line);
    expect(line.textContent).toBe(THINGS_NOT_LOADING);
  });
});
