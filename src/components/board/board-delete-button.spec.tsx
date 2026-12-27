/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  archiveBoardContentAction,
  deleteBoardContentAction,
} from '@/lib/actions/board-archive-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { boardQuestion } from '@/test-utils/press-and-confirm';

import { BoardDeleteButton } from './board-delete-button';
import { boardViewerFixture, MESSAGE_ID, TOPIC_ID } from './board-fixtures';

import type { BoardDeletable } from './board-delete-words';

vi.mock('@/lib/actions/board-archive-actions', () => ({
  archiveBoardContentAction: vi.fn(),
  deleteBoardContentAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const archive = vi.mocked(archiveBoardContentAction);
const deleteForGood = vi.mocked(deleteBoardContentAction);

const member = boardViewerFixture();
const moderator = boardViewerFixture({ isModerator: true });
const admin = boardViewerFixture({ isModerator: true, isAdmin: true });

const TOPIC: BoardDeletable = { kind: 'topic', id: TOPIC_ID };
const THREAD: BoardDeletable = {
  kind: 'message',
  id: MESSAGE_ID,
  isReply: false,
  replyCount: 2,
  authorName: 'ann',
};
const TAG: BoardDeletable = { kind: 'tag', value: 'flexi' };
const SOFT = { name: 'Soft delete' };

const show = (subject: BoardDeletable, viewer = moderator, onDeleted = vi.fn()) => {
  const page = boardReReadsPage();
  render(<BoardDeleteButton subject={subject} viewer={viewer} onDeleted={onDeleted} />, {
    wrapper: page.wrapper,
  });

  return { ...page, onDeleted };
};

const open = async (): Promise<HTMLElement> => {
  await userEvent.click(screen.getByRole('button'));

  return boardQuestion();
};

const press = (name: string): Promise<void> =>
  userEvent.click(within(boardQuestion()).getByRole('button', { name }));

beforeEach(() => {
  archive.mockReset();
  deleteForGood.mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
});

describe('BoardDeleteButton, who it is for', () => {
  it.each([
    ['a member', member],
    ['a guest', null],
  ])('is not there for %s', (_who, viewer) => {
    render(<BoardDeleteButton subject={TOPIC} viewer={viewer} />, {
      wrapper: boardReReadsPage().wrapper,
    });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is not there for General, which topics that lose their category go to', () => {
    show({ kind: 'category', value: 'GENERAL' });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('BoardDeleteButton, what it asks', () => {
  it.each<[string, BoardDeletable, string, string]>([
    [
      'Delete this topic',
      TOPIC,
      'Delete this topic?',
      'The topic and every message in it leave the board.',
    ],
    [
      'Delete the message by ann',
      THREAD,
      'Delete this message?',
      'The message and its 2 replies leave the board.',
    ],
    [
      'Delete the message by ann',
      { ...THREAD, replyCount: 1 },
      'Delete this message?',
      'The message and its reply leave the board.',
    ],
    [
      'Delete the message by ann',
      { ...THREAD, replyCount: 0 },
      'Delete this message?',
      'The message leaves the board.',
    ],
    [
      'Delete the reply by a member',
      { ...THREAD, isReply: true, replyCount: 0, authorName: null },
      'Delete this reply?',
      'The reply leaves the board.',
    ],
    [
      'Delete the tag #flexi',
      TAG,
      'Delete the tag #flexi?',
      'It comes off every topic that has it, and nobody can use it.',
    ],
    [
      'Delete the category Records',
      { kind: 'category', value: 'RECORDS' },
      'Delete the category Records?',
      'Its topics move to General, and nobody can choose it.',
    ],
  ])('%s: says what goes', async (control, subject, title, description) => {
    show(subject);
    expect(screen.getByRole('button', { name: control })).toBeInTheDocument();

    const question = await open();

    expect(question).toHaveAccessibleName(title);
    expect(question).toHaveAccessibleDescription(description);
  });

  it('is a soft delete already, which a moderator cannot change', async () => {
    show(TOPIC);

    const box = within(await open()).getByRole('checkbox', SOFT);

    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription(
      'Kept in the archive, where any moderator can restore it. Only an admin can delete for good.'
    );
  });

  it('lets an admin delete for good, and says that nobody can undo it', async () => {
    show(TOPIC, admin);
    const box = within(await open()).getByRole('checkbox', SOFT);
    expect(box).toBeChecked();

    await userEvent.click(box);

    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription('Nobody will be able to restore it, admins included.');
    expect(screen.getByRole('button', { name: 'Delete for good' })).toBeInTheDocument();
  });

  it('is a soft delete again each time it is opened', async () => {
    show(TOPIC, admin);
    await userEvent.click(within(await open()).getByRole('checkbox', SOFT));
    await press('Cancel');

    expect(within(await open()).getByRole('checkbox', SOFT)).toBeChecked();
    expect([archive.mock.calls, deleteForGood.mock.calls]).toEqual([[], []]);
  });

  it('gives focus back to its button when it is closed', async () => {
    show(TOPIC);
    await open();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.getByRole('button')).toHaveFocus());
  });
});

describe('BoardDeleteButton, what a yes does', () => {
  it('archives what it is for, says so, reads the board again and tells its caller', async () => {
    const subject = { kind: 'message', id: MESSAGE_ID } as const;
    archive.mockResolvedValueOnce({ success: true, data: subject });
    const { reReads, onDeleted } = show(THREAD);
    await open();

    await press('Delete');

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect([archive.mock.calls, deleteForGood.mock.calls]).toEqual([[[subject]], []]);
    expect(reReads()).toEqual([['board']]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['Moved to the archive.']]);
  });

  it('deletes for good only when an admin has unchecked it', async () => {
    deleteForGood.mockResolvedValueOnce({ success: true, data: TAG });
    const { onDeleted } = show(TAG, admin);
    await userEvent.click(within(await open()).getByRole('checkbox', SOFT));

    await press('Delete for good');

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect([archive.mock.calls, deleteForGood.mock.calls]).toEqual([[], [[TAG]]]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['Deleted for good.']]);
  });

  it('says why when it was refused, and tells its caller nothing', async () => {
    archive.mockResolvedValueOnce({ success: false, error: 'Nothing changed.', code: 'NOT_FOUND' });
    const { onDeleted } = show(TOPIC);
    await open();

    await press('Delete');

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([['Nothing changed.']]));
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
