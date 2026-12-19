/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardCreateTopicDialog } from './board-create-topic-dialog';

const createTopic = vi.hoisted(() => vi.fn());

vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({ createTopic }) }));

const TOPIC_ID = 'c'.repeat(24);
const member: BoardViewer = {
  id: 'a'.repeat(24),
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};
const onOpenChange = vi.fn();
const onCreated = vi.fn();

const renderDialog = (viewer: BoardViewer | null = member) =>
  render(
    <BoardCreateTopicDialog
      open
      viewer={viewer}
      onOpenChange={onOpenChange}
      onCreated={onCreated}
    />
  );

const fill = async (title: string, tags = ''): Promise<void> => {
  await userEvent.type(screen.getByLabelText('Title'), title);
  if (tags !== '') await userEvent.type(screen.getByLabelText('Tags'), tags);
};

const submit = (): Promise<void> =>
  userEvent.click(screen.getByRole('button', { name: 'Create topic' }));

beforeEach(() => {
  createTopic.mockReset();
});

describe('BoardCreateTopicDialog', () => {
  it('starts the topic with what was typed, its tags split, and reports it', async () => {
    const row = { id: TOPIC_ID, title: 'Flexi discs' };
    createTopic.mockResolvedValueOnce({ success: true, data: row });
    renderDialog();

    await fill('Flexi discs', 'flexi, 7-inch');
    await userEvent.type(screen.getByLabelText('Description'), 'Thin, bendy, loud.');
    await submit();

    await waitFor(() => expect(onCreated.mock.calls).toEqual([[row]]));
    expect(createTopic.mock.calls).toEqual([
      [
        {
          title: 'Flexi discs',
          description: 'Thin, bendy, loud.',
          category: 'GENERAL',
          tags: ['flexi', '7-inch'],
        },
      ],
    ]);
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });

  it('refuses a title that is too short before asking the server', async () => {
    renderDialog();

    await fill('ab');
    await submit();

    expect(
      await screen.findByText('Give the topic a title of at least 3 characters.')
    ).toBeInTheDocument();
    expect(createTopic).not.toHaveBeenCalled();
  });

  it('puts the server’s refusal on the field it names, and stays open', async () => {
    createTopic.mockResolvedValueOnce({
      success: false,
      error: 'Check the highlighted fields and try again.',
      code: 'INVALID_INPUT',
      fieldErrors: { title: ['That title is taken.'] },
    });
    renderDialog();

    await fill('Flexi discs');
    await submit();

    expect(await screen.findByText('That title is taken.')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('says a refusal that names no field', async () => {
    createTopic.mockResolvedValueOnce({
      success: false,
      error: 'You can start 5 topics a day. Try again tomorrow.',
      code: 'LIMIT_EXCEEDED',
    });
    renderDialog();

    await fill('Flexi discs');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can start 5 topics a day. Try again tomorrow.'
    );
  });

  it('shows a guest the way to sign in instead of the form', () => {
    renderDialog(null);

    expect(screen.getByText('Sign in to take part on the board.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/signin?callbackUrl=%2Fcommunity'
    );
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
  });
});
