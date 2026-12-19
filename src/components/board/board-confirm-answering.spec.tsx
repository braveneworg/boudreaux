/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  boardQuestion,
  holdClosingDialogs,
  pendingAction,
  pressAndConfirm,
} from '@/test-utils/press-and-confirm';

import { BoardConfirm } from './board-confirm';

/**
 * What a question does with a yes: it takes one, waits for the action, and
 * takes no other, while the action runs or while the question is on its way
 * out with its buttons still in the page.
 */

const onConfirm = vi.fn<() => Promise<void>>();

const renderWithTrigger = (): void => {
  render(
    <BoardConfirm
      title="Approve this message?"
      description="Everyone on the board will be able to see it."
      confirmLabel="Approve"
      trigger={<button type="button">Decide</button>}
      onConfirm={onConfirm}
    />
  );
};

const button = (name: string): HTMLElement => within(boardQuestion()).getByRole('button', { name });

/** Say yes to an action that is then still running. */
const answerAndWait = async (): Promise<() => void> => {
  const { running, settle } = pendingAction();
  onConfirm.mockReturnValue(running);
  await pressAndConfirm('Decide', 'Approve');

  return settle;
};

/** The question is on its way out: closed, and still in the page. */
const isClosing = (): Promise<void> =>
  waitFor(() => {
    expect(boardQuestion().getAttribute('data-state')).toBe('closed');
  });

beforeEach(() => {
  vi.resetAllMocks();
  onConfirm.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BoardConfirm, once the reader has said yes', () => {
  it('stays open while the action runs, yes marked unavailable but not disabled', async () => {
    renderWithTrigger();

    await answerAndWait();

    // A disabled button drops focus, and the keyboard would leave the question.
    expect([
      button('Approve').getAttribute('aria-disabled'),
      button('Approve').hasAttribute('disabled'),
    ]).toEqual(['true', false]);
  });

  it('runs the action once, however often yes is pressed while it runs', async () => {
    renderWithTrigger();
    await answerAndWait();

    await userEvent.dblClick(button('Approve'));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps focus on yes while the action runs, so the keyboard stays in the question', async () => {
    renderWithTrigger();

    await answerAndWait();

    expect(button('Approve')).toHaveFocus();
  });

  it('can still be closed while the action runs, should the action never answer', async () => {
    renderWithTrigger();
    await answerAndWait();

    await userEvent.click(button('Cancel'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('takes no second yes when it is asked again while the first still runs', async () => {
    renderWithTrigger();
    await answerAndWait();
    await userEvent.click(button('Cancel'));

    await pressAndConfirm('Decide', 'Approve');

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('takes no second yes on its way out, once the action has settled', async () => {
    holdClosingDialogs();
    renderWithTrigger();
    await pressAndConfirm('Decide', 'Approve');
    await isClosing();

    await userEvent.click(button('Approve'));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('takes no yes on its way out after a Cancel', async () => {
    holdClosingDialogs();
    renderWithTrigger();
    await userEvent.click(screen.getByRole('button', { name: 'Decide' }));
    await userEvent.click(button('Cancel'));
    await isClosing();

    await userEvent.click(button('Approve'));

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('closes once the action has settled', async () => {
    renderWithTrigger();
    const settle = await answerAndWait();

    settle();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('gives focus back to its control once it has closed', async () => {
    renderWithTrigger();

    await pressAndConfirm('Decide', 'Approve');

    await waitFor(() => expect(screen.getByRole('button', { name: 'Decide' })).toHaveFocus());
  });
});
