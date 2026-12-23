/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import BoardLayout from './layout';

describe('the message board’s layout', () => {
  it('shows the board', () => {
    render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(screen.getByText('The board')).toBeInTheDocument();
  });

  it('marks the page as the board’s, which the root layout reads below md', () => {
    const { container } = render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(container.firstElementChild).toHaveAttribute('data-board-page');
  });

  it('keeps the board on white where the page behind it is the footer’s background colour', () => {
    const { container } = render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(container.firstElementChild).toHaveClass('max-md:bg-background');
  });

  it('passes the height of main on, so the board’s frame is laid out as before', () => {
    const { container } = render(
      <BoardLayout>
        <p>The board</p>
      </BoardLayout>
    );

    expect(container.firstElementChild).toHaveClass('flex', 'grow', 'flex-col');
  });
});
