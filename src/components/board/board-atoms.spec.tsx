/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardAvatar } from './board-avatar';
import { BoardBody } from './board-body';
import { BoardEmptyState, BoardErrorState, BoardLoadingRows } from './board-states';
import { BoardTime } from './board-time';

vi.mock('./use-board-now', () => ({
  useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z'),
}));

const author = { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) };

describe('BoardTime', () => {
  // The wording per time zone is the formatter's own spec; the zone here is
  // the machine's, so this reads the shape and not the hour.
  it('writes when a message was posted, machine-readable too', () => {
    const { container } = render(<BoardTime iso="2026-12-17T10:02:00.000Z" />);

    const time = container.querySelector('time');

    expect(time).toHaveTextContent(/^(Today|Yesterday) at \d{1,2}:\d{2} [AP]M$/);
    expect(time).toHaveAttribute('datetime', '2026-12-17T10:02:00.000Z');
  });

  it('writes how long ago a topic was started', () => {
    render(<BoardTime iso="2026-12-17T15:33:00.000Z" as="age" />);

    expect(screen.getByText('12 min ago')).toBeInTheDocument();
  });
});

describe('BoardAvatar', () => {
  it('draws the member’s avatar as decoration: the name beside it says whose it is', () => {
    const { container } = render(<BoardAvatar author={author} size={40} />);

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws a blank square for a member who was removed', () => {
    const { container } = render(<BoardAvatar author={null} size={40} />);

    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('BoardBody', () => {
  it('renders the stored markup: a mention in bold and a link as a link', () => {
    render(
      <BoardBody html='<p><strong data-mention="ann">@ann</strong> see <a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">this</a></p>' />
    );

    expect(screen.getByText('@ann').tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'this' })).toHaveAttribute(
      'href',
      'https://example.com'
    );
  });

  it('renders nothing for an empty body', () => {
    const { container } = render(<BoardBody html="" />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('BoardLoadingRows', () => {
  it('says what is loading to a screen reader, once', () => {
    render(<BoardLoadingRows label="Loading topics" rows={3} />);

    expect(screen.getByRole('status', { name: 'Loading topics' })).toBeInTheDocument();
  });
});

describe('BoardEmptyState', () => {
  it('says what is missing and what to do about it', () => {
    render(
      <BoardEmptyState title="No topics yet">Start the first one with Create.</BoardEmptyState>
    );

    expect(screen.getByText('No topics yet')).toBeInTheDocument();
    expect(screen.getByText('Start the first one with Create.')).toBeInTheDocument();
  });
});

describe('BoardErrorState', () => {
  it('says what failed and offers to try again', async () => {
    const onRetry = vi.fn();
    render(<BoardErrorState message="Topics did not load." onRetry={onRetry} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Topics did not load.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
