/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useState } from 'react';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { boardQuestion, pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { BoardConfirm, removalQuestion } from './board-confirm';

const onConfirm = vi.fn<() => Promise<void>>();
const onOpenChange = vi.fn<(open: boolean) => void>();
const restoreFocus = vi.fn<() => void>();

const QUESTION = {
  title: 'Approve this message?',
  description: 'Everyone on the board will be able to see it.',
  confirmLabel: 'Approve',
};

const renderWithTrigger = (): void => {
  render(
    <BoardConfirm
      {...QUESTION}
      trigger={<button type="button">Decide</button>}
      onConfirm={onConfirm}
    />
  );
};

/** A caller that opens the question itself, as the report dialog does. */
const CallerOpened = () => {
  const [open, setOpen] = useState(true);

  return (
    <BoardConfirm
      {...QUESTION}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setOpen(next);
      }}
      restoreFocus={restoreFocus}
      onConfirm={onConfirm}
    />
  );
};

const button = (name: string): HTMLElement => within(boardQuestion()).getByRole('button', { name });

beforeEach(() => {
  vi.resetAllMocks();
  onConfirm.mockResolvedValue(undefined);
});

describe('BoardConfirm', () => {
  it('asks nothing until its control is pressed', () => {
    renderWithTrigger();

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks the question, with what going ahead does, when its control is pressed', async () => {
    renderWithTrigger();

    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));

    expect(screen.getByRole('alertdialog', { name: QUESTION.title })).toHaveAccessibleDescription(
      QUESTION.description
    );
  });

  it('runs nothing just for being asked', async () => {
    renderWithTrigger();

    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('runs the action once when the reader says yes', async () => {
    renderWithTrigger();

    await pressAndConfirm('Decide', 'Approve');

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('runs nothing, and closes, when the reader cancels', async () => {
    renderWithTrigger();
    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));

    await userEvent.click(button('Cancel'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('runs nothing when the reader presses Escape', async () => {
    renderWithTrigger();
    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  describe('opened by its caller, with no control of its own', () => {
    it('asks while its caller says it is open', () => {
      render(<CallerOpened />);

      expect(boardQuestion()).toBeInTheDocument();
    });

    it('tells its caller when the reader cancels', async () => {
      render(<CallerOpened />);

      await userEvent.click(button('Cancel'));

      expect(onOpenChange.mock.calls).toEqual([[false]]);
    });

    it('tells its caller nothing while the action runs', async () => {
      onConfirm.mockReturnValue(pendingAction().running);
      render(<CallerOpened />);

      await userEvent.click(button('Approve'));

      expect([onConfirm.mock.calls.length, onOpenChange.mock.calls]).toEqual([1, []]);
    });

    it('tells its caller it closed once the action has settled', async () => {
      render(<CallerOpened />);

      await userEvent.click(button('Approve'));

      await waitFor(() => expect(onOpenChange.mock.calls).toEqual([[false]]));
    });

    it('has its caller put focus back once it has closed', async () => {
      render(<CallerOpened />);

      await userEvent.click(button('Cancel'));

      await waitFor(() => expect(restoreFocus).toHaveBeenCalledTimes(1));
    });
  });
});

describe('removalQuestion', () => {
  it('asks about the member by name, and says what removal does and who can undo it', () => {
    expect(removalQuestion('rowdy')).toEqual({
      title: 'Remove rowdy from the board?',
      description:
        'They will not be able to post, and every message they wrote will be hidden. A moderator can let them back.',
      confirmLabel: 'Remove from the board',
    });
  });
});
