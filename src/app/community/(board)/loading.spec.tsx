/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import BoardLoading from './loading';

// The frame's own empty state, standing in for itself. That it is as tall
// as the board's frame and lays its panels in the board's grid is
// `board-frame.spec.tsx`'s to prove.
vi.mock('@/components/board/board-frame', () => ({
  BoardFrameSkeleton: ({ label }: { label: string }) => (
    <div data-testid="board-frame-skeleton" role="status" aria-label={label} />
  ),
}));

describe('the message board’s loading state', () => {
  it('says the board is loading', () => {
    render(<BoardLoading />);

    expect(screen.getByRole('status', { name: 'Loading the message board' })).toBeInTheDocument();
  });

  it('is the board’s frame with nothing in it yet, so the board does not jump when it arrives', () => {
    const { container } = render(<BoardLoading />);

    expect(container.firstElementChild).toBe(screen.getByTestId('board-frame-skeleton'));
  });
});
