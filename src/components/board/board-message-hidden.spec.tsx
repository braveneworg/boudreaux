/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import type { BoardViewer } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessage } from './board-message';

vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));

/** A message whose author was removed from the board, with two replies under it. */
const renderHidden = (viewer: BoardViewer) => {
  const message = boardMessageFixture({ hidden: true, author: null, bodyHtml: '', replyCount: 2 });

  return render(<BoardMessage message={message} viewer={viewer} variant="message" />, {
    wrapper: createQueryWrapper(),
  });
};

describe('BoardMessage, hidden', () => {
  it('lets a moderator delete a hidden message, whose thread is still there', () => {
    renderHidden(boardViewerFixture({ isModerator: true }));

    expect(screen.getAllByRole('button')).toEqual([
      screen.getByRole('button', { name: 'Delete the message by a member' }),
    ]);
  });

  it('leaves a placeholder for a hidden message, with no author and nothing to press', () => {
    renderHidden(boardViewerFixture());

    expect(
      screen.getByText('This message is hidden: its author was removed from the board.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
