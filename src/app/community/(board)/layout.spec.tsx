/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import BoardLayout from './layout';

// The sheet, standing in for itself. What it is, and that the root layout
// reads its mark, is `board-frame.spec.tsx`'s to prove.
vi.mock('@/components/board/board-frame', () => ({
  BoardPageSheet: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="board-page-sheet">{children}</div>
  ),
}));

describe('the message board’s layout', () => {
  it('shows the board', () => {
    render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(screen.getByText('The board')).toBeInTheDocument();
  });

  it('lays the board on the sheet of the board’s page, and adds nothing around it', () => {
    const { container } = render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(container.firstElementChild).toBe(screen.getByTestId('board-page-sheet'));
    expect(within(screen.getByTestId('board-page-sheet')).getByText('The board')).toBeVisible();
  });
});
