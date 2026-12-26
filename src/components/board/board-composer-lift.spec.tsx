/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  BoardLiftScene,
  boardLiftWindow,
  installBoardLiftWindow,
  liftedBox,
  liftField,
  liftPlace,
} from '@/test-utils/board-lift-scene';

// When the composer lifts and goes back. Where it goes is in `board-composer-place.spec.ts`,
// and what a browser makes of it in `community-board-composer-lift.spec.ts`.

installBoardLiftWindow();

describe('the composer, lifted over the messages', () => {
  it('lifts when the reader puts the caret in it, and says how to put it back', async () => {
    render(<BoardLiftScene />);
    expect(liftPlace()).toBe('docked');

    await userEvent.click(liftField());

    expect(liftPlace()).toBe('lifted');
    expect(liftField()).toHaveFocus();
    expect(screen.getByText('Press Escape to put the message box back here.')).toBeInTheDocument();
  });

  it('waits for the press to end, so the field is not moved from under it', () => {
    render(<BoardLiftScene />);

    fireEvent.pointerDown(liftField());
    act(() => liftField().focus());
    expect(liftPlace()).toBe('docked');

    fireEvent.pointerUp(document.body);
    expect(liftPlace()).toBe('lifted');
  });

  it('stays on its bar on a phone', async () => {
    boardLiftWindow.matches = false;
    render(<BoardLiftScene />);

    await userEvent.click(liftField());

    expect(liftPlace()).toBe('docked');
  });

  it('goes back when the window has no room for it any more', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());

    boardLiftWindow.matches = false;
    act(() => boardLiftWindow.listeners.forEach((listener) => listener()));

    expect(liftPlace()).toBe('docked');
  });

  it('stays when the window changes size and still has room', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());

    act(() => boardLiftWindow.listeners.forEach((listener) => listener()));

    expect(liftPlace()).toBe('lifted');
  });

  it('is put over the last message again once the messages have been scrolled', async () => {
    const { container } = render(<BoardLiftScene />);
    const sized = (selector: string, top: () => number, height: number): void => {
      const [element] = container.querySelectorAll<HTMLElement>(selector);
      element.getBoundingClientRect = () => new DOMRect(0, top(), 900, height);
    };
    let messageTop = 400;
    sized('[data-board-frame]', () => 0, 900);
    sized('[data-board-scroller]', () => 0, 800);
    sized('[data-board-composer]', () => 100, 200);
    sized('[data-board-message]', () => messageTop, 100);
    await userEvent.click(liftField());
    const lowerEdge = (): number => 900 - Number.parseFloat(liftedBox()?.style.bottom ?? '');
    expect(lowerEdge()).toBe(400 - 24);

    messageTop = 500;
    fireEvent.scroll(screen.getByTestId('messages'));

    await waitFor(() => expect(lowerEdge()).toBe(500 - 24));
  });

  it('is not taken hold of by another mouse button', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());
    const handle = screen.getByRole('button', { name: 'Move the message box' });
    handle.setPointerCapture = vi.fn();

    fireEvent.pointerDown(handle, { button: 2 });

    expect(handle.setPointerCapture).not.toHaveBeenCalled();
  });

  it('goes back on Escape, and stays while the reader writes on', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());

    await userEvent.keyboard('{Escape}');
    fireEvent.input(liftField());
    expect(liftPlace()).toBe('docked');
    expect(liftField()).toHaveFocus();

    await userEvent.click(liftField());
    expect(liftPlace()).toBe('lifted');
  });

  it('goes back from its own button', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());
    await userEvent.click(screen.getByRole('button', { name: 'Put the message box back' }));

    expect(liftPlace()).toBe('docked');
    // The button went with it, so the caret is left where the reader was writing.
    expect(liftField()).toHaveFocus();
  });

  it.each([
    ['goes back', 'nothing is written', '', 'docked'],
    ['stays', 'something is written', '<p>Rust.</p>', 'lifted'],
  ])('%s when a message is pressed and %s', async (_does, _when, written, expected) => {
    render(<BoardLiftScene written={written} />);
    await userEvent.click(liftField());

    await userEvent.click(screen.getByRole('button', { name: 'A message' }));

    expect(liftPlace()).toBe(expected);
  });

  it('stays when something outside the board is pressed, as a dialog of its own is', async () => {
    render(<BoardLiftScene />);
    await userEvent.click(liftField());
    await userEvent.click(screen.getByRole('button', { name: 'Outside the board' }));

    expect(liftPlace()).toBe('lifted');
  });

  it('goes back once the message is posted, and lifts again with the next words', async () => {
    render(<BoardLiftScene written="<p>Rust.</p>" />);
    await userEvent.click(liftField());
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(liftPlace()).toBe('docked'));

    // The editor takes the caret back by itself: that is not the reader's doing.
    act(() => liftField().focus());
    expect(liftPlace()).toBe('docked');

    fireEvent.input(liftField());
    expect(liftPlace()).toBe('lifted');
  });

  it('is not lifted by what is typed in a dialog it opened', () => {
    render(<BoardLiftScene />);

    fireEvent.input(screen.getByLabelText('In a dialog it opened'));

    expect(liftPlace()).toBe('docked');
  });

  it('stays when the message was refused', async () => {
    render(<BoardLiftScene written="<p>Rust.</p>" refusal="Too fast." />);
    await userEvent.click(liftField());

    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(liftPlace()).toBe('lifted');
  });
});
