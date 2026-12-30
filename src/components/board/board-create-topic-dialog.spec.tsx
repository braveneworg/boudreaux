/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { createBoardTopicAction } from '@/lib/actions/board-actions';
import type { BoardViewer } from '@/lib/types/domain/board';
import { installBoardComposerServer, memberWhoAttaches } from '@/test-utils/board-composer-scene';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { fakeAction } from '@/test-utils/fake-action';
import { pendingAction } from '@/test-utils/press-and-confirm';

import { BoardComposerProvider } from './board-composer';
import { BoardCreateTopicDialog } from './board-create-topic-dialog';

vi.mock('@/lib/actions/board-actions', () => ({ createBoardTopicAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const createTopic = fakeAction(createBoardTopicAction);
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';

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

/** Open the dialog, and say what it asks to have read again. */
const renderDialog = (viewer: BoardViewer | null = member): (() => unknown[]) => {
  const { wrapper, reReads } = boardReReadsPage();
  render(
    <BoardComposerProvider viewerState={{ ...memberWhoAttaches(), viewer }}>
      <BoardCreateTopicDialog
        open
        viewer={viewer}
        onOpenChange={onOpenChange}
        onCreated={onCreated}
      />
    </BoardComposerProvider>,
    { wrapper }
  );

  return reReads;
};

const fill = async (title: string, tags = ''): Promise<void> => {
  await userEvent.type(screen.getByLabelText('Title'), title);
  if (tags !== '') await userEvent.type(screen.getByLabelText('Tags'), tags);
};

const submit = (): Promise<void> =>
  userEvent.click(screen.getByRole('button', { name: 'Create topic' }));

installBoardComposerServer();

beforeEach(() => {
  createTopic.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardCreateTopicDialog', () => {
  it('warns of a word that is not allowed, and keeps the topic to be changed', async () => {
    const words = 'The title contains “word”, which we don’t allow here.';
    createTopic.mockResolvedValueOnce({
      success: false,
      error: words,
      code: 'INVALID_INPUT',
      fieldErrors: { title: [words] },
      blockedLanguage: true,
    });
    renderDialog();
    await fill('A blocked word');
    await submit();

    const warning = await screen.findByRole('alertdialog', { name: 'Your post wasn’t sent' });
    expect(warning).toHaveAccessibleDescription(words);
    await userEvent.click(screen.getByRole('button', { name: 'Change it' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Title')).toHaveValue('A blocked word');
    expect(screen.getByLabelText('Title')).toHaveFocus();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('starts the topic with what was typed, its tags split, and reports it', async () => {
    const row = { id: TOPIC_ID, title: 'Flexi discs' };
    createTopic.mockResolvedValueOnce({ success: true, data: row });
    renderDialog();

    await fill('Flexi discs', 'flexi, 7-inch');
    await submit();

    await waitFor(() => expect(onCreated.mock.calls).toEqual([[row]]));
    expect(createTopic.mock.calls).toEqual([
      [
        {
          title: 'Flexi discs',
          description: '',
          category: 'GENERAL',
          tags: ['flexi', '7-inch'],
        },
      ],
    ]);
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });

  it('starts the topic in the category that was searched for and chosen', async () => {
    createTopic.mockResolvedValueOnce({ success: true, data: { id: TOPIC_ID, title: 'Top 40' } });
    renderDialog();

    await fill('Top 40');
    await userEvent.click(screen.getByRole('combobox', { name: 'Category' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Search categories' }), 'radio');
    await userEvent.click(screen.getByRole('option', { name: 'Radio & Charts' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await submit();

    await waitFor(() => expect(createTopic.mock.calls).toHaveLength(1));
    expect(createTopic.mock.calls.at(0)?.at(0)).toMatchObject({ category: 'RADIO_AND_CHARTS' });
  });

  // A browser submits the form a field belongs to when Enter is pressed in
  // it; that it does is in `community-board.spec.ts`.
  it('has its fields and its button belong to the one form', () => {
    renderDialog();

    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Create topic' });
    const formsOf = ['Title', 'Tags'].map(
      (name) => screen.getByLabelText<HTMLInputElement>(name).form
    );

    expect(button.form).not.toBeNull();
    expect(formsOf).toEqual([button.form, button.form]);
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

  it('says the board could not be reached, above the buttons and in no toast', async () => {
    createTopic.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderDialog();

    await fill('Flexi discs');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_REACHED);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('holds the form and says Creating while the topic is on its way', async () => {
    const { running, settle } = pendingAction();
    createTopic.mockReturnValueOnce(
      running.then(() => ({ success: false, error: 'No.', code: 'UNKNOWN' }))
    );
    renderDialog();
    await fill('Flexi discs');

    await submit();
    const onItsWay = [
      screen.getByRole('button', { name: 'Creating…' }).hasAttribute('disabled'),
      screen.getByLabelText('Title').hasAttribute('disabled'),
    ];
    settle();

    expect(await screen.findByRole('button', { name: 'Create topic' })).toBeEnabled();
    expect(onItsWay).toEqual([true, true]);
  });

  it('reads the board again once the topic is started', async () => {
    createTopic.mockResolvedValueOnce({ success: true, data: { id: TOPIC_ID } });
    const reReads = renderDialog();

    await fill('Flexi discs');
    await submit();

    await waitFor(() => expect(reReads()).toEqual([['board']]));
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
