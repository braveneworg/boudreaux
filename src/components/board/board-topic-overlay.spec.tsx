/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardTopicOverlay } from './board-topic-overlay';

/** The shown topic, holding a link a reader may be on. */
const overlay = (onClose: () => void) => (
  <BoardTopicOverlay onClose={onClose}>
    <a href="/community">A link in the topic</a>
  </BoardTopicOverlay>
);

/** Let a fade that ends at once, as it does with nothing to animate, tell its caller. */
const settle = (): Promise<void> => Promise.resolve();

describe('BoardTopicOverlay', () => {
  it('asks to be taken away once, however often Close topic is pressed', async () => {
    const onClose = vi.fn();
    render(overlay(onClose));
    const close = screen.getByRole('button', { name: 'Close topic' });

    fireEvent.click(close);
    fireEvent.click(close);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays at a key that is not Escape', async () => {
    const onClose = vi.fn();
    render(overlay(onClose));

    await userEvent.keyboard('a{Enter}');
    await settle();

    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks to be taken away at Escape pressed on something in it', async () => {
    const onClose = vi.fn();
    render(overlay(onClose));
    screen.getByRole('link', { name: 'A link in the topic' }).focus();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('stays at Escape pressed outside it, which is for what the reader is in', async () => {
    const onClose = vi.fn();
    render(overlay(onClose));

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await settle();

    expect(onClose).not.toHaveBeenCalled();
  });

  it('tells the caller’s latest function, not the one it was shown with', async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(overlay(first));
    rerender(overlay(latest));

    await userEvent.click(screen.getByRole('button', { name: 'Close topic' }));

    await waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });

  it('leaves the focus where the reader put it when its caller renders again', () => {
    const { rerender } = render(overlay(vi.fn()));
    const link = screen.getByRole('link', { name: 'A link in the topic' });
    link.focus();

    rerender(overlay(vi.fn()));

    expect(link).toHaveFocus();
  });
});
