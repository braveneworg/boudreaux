/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import BoardLoading from './loading';

describe('the message board’s loading state', () => {
  it('says the board is loading', () => {
    render(<BoardLoading />);

    expect(screen.getByRole('status', { name: 'Loading the message board' })).toBeInTheDocument();
  });

  it('fills the same frame as the board, so the board does not jump when it arrives', () => {
    const { container } = render(<BoardLoading />);

    expect(container.firstElementChild).toHaveClass(
      'h-[calc(100dvh-3.625rem)]',
      'md:h-[calc(100dvh-7.625rem)]',
      'xl:h-[calc(100dvh-8rem)]'
    );
  });

  it('keeps the live chat’s floating button away, as the board does', () => {
    const { container } = render(<BoardLoading />);

    expect(container.firstElementChild).toHaveAttribute('data-board');
  });
});
