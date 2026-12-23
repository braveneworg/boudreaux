/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardMessageMatchView, BoardMessageSearchView } from '@/lib/types/domain/board';

import { boardMessageFixture, TOPIC_ID } from './board-fixtures';
import { BoardSearchSnippets } from './board-search-snippets';

const OTHER_TOPIC = '9'.repeat(24);
const pushState = vi.spyOn(globalThis.history, 'pushState');
const onGo = vi.fn();

const row = (
  index: number,
  overrides: Partial<BoardMessageMatchView> = {}
): BoardMessageMatchView => ({
  ...boardMessageFixture({ id: index.toString(16).padStart(24, '0'), topicId: OTHER_TOPIC }),
  topicTitle: 'Zine swap',
  bodyText: `A flexi disc, number ${index}`,
  ...overrides,
});

const found = (count: number, total = count): BoardMessageSearchView => ({
  total,
  rows: Array.from({ length: count }, (_, index) => row(index)),
});

const renderSnippets = (answer: BoardMessageSearchView, term = 'flexi') =>
  render(<BoardSearchSnippets term={term} found={answer} topicId={TOPIC_ID} onGo={onGo} />);

beforeEach(() => {
  pushState.mockReset();
  onGo.mockReset();
});

describe('BoardSearchSnippets', () => {
  it('shows nothing when nothing matched', () => {
    const { container } = renderSnippets(found(0));

    expect(container).toBeEmptyDOMElement();
  });

  it('shows the first three matches, each with its topic, its author and the term marked', () => {
    renderSnippets(found(5, 12), 'FLEXI');

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByRole('link')).toHaveAttribute(
      'href',
      `/community?topic=${OTHER_TOPIC}`
    );
    expect(items[0]).toHaveTextContent('Zine swap');
    expect(items[0]).toHaveTextContent('@ann');
    expect(within(items[0]).getByText('flexi').tagName).toBe('MARK');
  });

  it('marks nothing in a match found by its topic', () => {
    renderSnippets({ total: 1, rows: [row(1, { bodyText: 'Found by its topic.' })] });

    expect(screen.getByRole('listitem')).toHaveTextContent('Found by its topic.');
    expect(screen.getByRole('listitem').querySelector('mark')).toBeNull();
  });

  it('names no author for a message that has none', () => {
    renderSnippets({ total: 1, rows: [row(1, { author: null })] });

    expect(screen.getByRole('listitem')).not.toHaveTextContent('@');
  });

  it('opens a match’s topic and tells its caller', async () => {
    renderSnippets(found(1));

    await userEvent.click(within(screen.getByRole('listitem')).getByRole('link'));

    expect(pushState.mock.calls).toEqual([[null, '', `/community?topic=${OTHER_TOPIC}`]]);
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('links to every match, keeping the open topic to come back to', async () => {
    renderSnippets(found(3, 12));

    await userEvent.click(screen.getByRole('link', { name: 'See all 12 matches' }));

    expect(pushState.mock.calls).toEqual([
      [null, '', `/community?topic=${TOPIC_ID}&view=search&q=flexi`],
    ]);
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('offers no link to every match when it shows them all', () => {
    renderSnippets(found(3));

    expect(screen.queryByRole('link', { name: /See all/ })).not.toBeInTheDocument();
  });
});
