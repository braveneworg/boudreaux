/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { ANN, BO, boardTopicFixture } from './board-fixtures';
import { BoardTopicHeader } from './board-topic-header';

vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

describe('BoardTopicHeader', () => {
  it('names the topic in a heading under the page’s own', () => {
    render(<BoardTopicHeader topic={boardTopicFixture()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeInTheDocument();
  });

  it('says who started it and when', () => {
    const { container } = render(<BoardTopicHeader topic={boardTopicFixture()} />);

    expect(screen.getByText('@ann')).toBeInTheDocument();
    expect(screen.getByText(/started this/)).toBeInTheDocument();
    expect(container.querySelector('time')).toHaveAttribute('datetime', '2026-12-12T21:14:00.000Z');
  });

  it('names no one when its creator was removed from the board', () => {
    render(<BoardTopicHeader topic={boardTopicFixture({ creator: null })} />);

    expect(screen.getByText(/A removed member started this/)).toBeInTheDocument();
  });

  it('shows its description, category and tags', () => {
    render(<BoardTopicHeader topic={boardTopicFixture()} />);

    expect(screen.getByText('Thin, bendy, loud.')).toBeInTheDocument();
    expect(screen.getByText('Records')).toBeInTheDocument();
    expect(screen.getByText('#flexi')).toBeInTheDocument();
    expect(screen.getByText('#7-inch')).toBeInTheDocument();
  });

  it('leaves out a description the topic does not have', () => {
    const { container } = render(
      <BoardTopicHeader topic={boardTopicFixture({ description: '' })} />
    );

    expect(container.querySelector('[data-board-description]')).toBeNull();
  });

  it('counts the people who have posted, for a reader who cannot see the avatars', () => {
    render(
      <BoardTopicHeader
        topic={boardTopicFixture({ participants: [ANN, BO], participantCount: 2 })}
      />
    );

    expect(screen.getByText('2 people have posted here')).toBeInTheDocument();
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('says how many more have posted than the avatars shown', () => {
    render(
      <BoardTopicHeader
        topic={boardTopicFixture({ participants: [ANN, BO], participantCount: 26 })}
      />
    );

    expect(screen.getByText('+24')).toBeInTheDocument();
    expect(screen.getByText('26 people have posted here')).toBeInTheDocument();
  });

  it('shows no avatars for a topic nobody has posted in', () => {
    render(
      <BoardTopicHeader topic={boardTopicFixture({ participants: [], participantCount: 0 })} />
    );

    expect(screen.queryByText(/have posted here|has posted here/)).not.toBeInTheDocument();
  });
});
