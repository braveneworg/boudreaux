/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useState } from 'react';

import { act, render, screen, waitFor } from '@testing-library/react';

import { archiveBoardContentAction } from '@/lib/actions/board-archive-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';

import { BoardDeleteButton } from './board-delete-button';
import { boardViewerFixture, MESSAGE_ID, TOPIC_ID } from './board-fixtures';

import type { BoardDeletable } from './board-delete-words';

vi.mock('@/lib/actions/board-archive-actions', () => ({ archiveBoardContentAction: vi.fn() }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const TOPIC: BoardDeletable = { kind: 'topic', id: TOPIC_ID };
const REPLY: BoardDeletable = {
  kind: 'message',
  id: MESSAGE_ID,
  isReply: true,
  replyCount: 0,
  authorName: 'ann',
};

/** A board with one thing on it, whose button goes as it is deleted. */
const Board = ({ subject }: { subject: BoardDeletable }) => {
  const [isThere, setIsThere] = useState(true);

  return (
    <div data-board="" data-testid="board">
      <section data-board-panel="messages" aria-label="Messages">
        {isThere && (
          <BoardDeleteButton
            subject={subject}
            viewer={boardViewerFixture({ isModerator: true })}
            onDeleted={() => setIsThere(false)}
          />
        )}
      </section>
    </div>
  );
};

const deleteFrom = async (subject: BoardDeletable, control: string): Promise<void> => {
  vi.mocked(archiveBoardContentAction).mockResolvedValueOnce({ success: true, data: TOPIC });
  render(<Board subject={subject} />, { wrapper: boardReReadsPage().wrapper });
  await pressAndConfirm(control, 'Delete');
};

describe('BoardDeleteButton, where focus goes once its button has left the board', () => {
  it('is the panel a message was in, for as long as the panel has the focus', async () => {
    await deleteFrom(REPLY, 'Delete the reply by ann');

    const panel = screen.getByRole('region', { name: 'Messages' });
    await waitFor(() => expect(panel).toHaveFocus());
    act(() => panel.blur());
    // Left focusable, the panel would take the arrow keys from the list in it at each click.
    expect(panel).not.toHaveAttribute('tabindex');
  });

  it('is the board for a topic, though its panel is still there: a phone is about to hide it', async () => {
    await deleteFrom(TOPIC, 'Delete this topic');

    await waitFor(() => expect(screen.getByTestId('board')).toHaveFocus());
  });
});
