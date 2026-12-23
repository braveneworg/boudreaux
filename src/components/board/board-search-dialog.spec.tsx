/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import type { BoardMessageMatchView } from '@/lib/types/domain/board';
import { HttpError } from '@/utils/fetch-and-parse';

import { boardMessageFixture, TOPIC_ID } from './board-fixtures';
import { BoardSearchDialog } from './board-search-dialog';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/queries/use-board-message-search-query', () => ({
  useBoardMessageSearchQuery: vi.fn(),
}));

const OTHER_TOPIC = '9'.repeat(24);
const PAUSE_MS = 400;
const search = vi.mocked(useBoardMessageSearchQuery);
const pushState = vi.spyOn(globalThis.history, 'pushState');

const row = (index: number, bodyText = `A flexi disc, number ${index}`): BoardMessageMatchView => ({
  ...boardMessageFixture({ id: index.toString(16).padStart(24, '0'), topicId: OTHER_TOPIC }),
  topicTitle: 'Zine swap',
  bodyText,
});

const state = (overrides: object): never =>
  ({ data: undefined, isPending: false, isError: false, error: null, ...overrides }) as never;

/** Answers every search that is asked with this; a search for nothing stays unasked. */
const answer = (overrides: object): void => {
  search.mockImplementation((term) => state(term === '' ? { isPending: true } : overrides));
};

const found = (count: number, total = count): object => ({
  data: { total, rows: Array.from({ length: count }, (_, index) => row(index)) },
});

const open = (q = ''): void => {
  render(<BoardSearchDialog topicId={TOPIC_ID} q={q} />);
  fireEvent.click(screen.getByRole('button', { name: 'Search messages' }));
};

const field = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search messages' });
const type = (text: string): void => {
  fireEvent.change(field(), { target: { value: text } });
};
const pause = (ms = PAUSE_MS): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const status = (): HTMLElement => within(screen.getByRole('dialog')).getByRole('status');
const asked = (): string | undefined => search.mock.calls.at(-1)?.[0];

beforeEach(() => {
  vi.useFakeTimers();
  search.mockReset();
  pushState.mockReset();
  answer(found(0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BoardSearchDialog', () => {
  it('is shut until its button is pressed', () => {
    render(<BoardSearchDialog topicId={TOPIC_ID} q="" />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens empty, saying what it searches', () => {
    open();

    expect(screen.getByRole('dialog', { name: 'Search' })).toBeInTheDocument();
    expect(field()).toHaveValue('');
    expect(status()).toHaveTextContent('Search by topic, category, username, tag or text.');
    expect(asked()).toBe('');
  });

  it('searches once the reader pauses, and not before', () => {
    open();

    type(' flexi ');
    pause(PAUSE_MS - 1);
    expect(asked()).toBe('');
    expect(status()).toHaveTextContent('Searching…');

    pause(1);
    expect(asked()).toBe('flexi');
  });

  it('does not search for one letter on a pause', () => {
    open();

    type('f');
    pause();

    expect(asked()).toBe('');
    expect(status()).toHaveTextContent('Search by topic, category, username, tag or text.');
  });

  it('searches at once on Enter, even for one letter', () => {
    open();

    type('f');
    fireEvent.submit(screen.getByRole('search'));

    expect(asked()).toBe('f');
  });

  it('searches at once on its button', () => {
    open();

    type('flexi');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Search' }));

    expect(asked()).toBe('flexi');
  });

  it('waits for a pause again once the reader types on from a search made at once', () => {
    open();
    type('f');
    fireEvent.submit(screen.getByRole('search'));

    type('fl');
    type('f');

    expect(asked()).toBe('');
  });

  it('does not search for nothing', () => {
    open();

    type('   ');
    fireEvent.submit(screen.getByRole('search'));
    pause();

    expect(asked()).toBe('');
  });

  it.each([
    [1, '1 match found'],
    [12, '12 matches found'],
    [0, 'No matches found'],
  ])('says how many match: %i', (total, said) => {
    answer(found(Math.min(total, 3), total));
    open();

    type('flexi');
    pause();

    expect(status()).toHaveTextContent(said);
  });

  it('says a search is running', () => {
    answer({ isPending: true });
    open();

    type('flexi');
    pause();

    expect(status()).toHaveTextContent('Searching…');
  });

  it('says the search did not run', () => {
    answer({ isError: true, error: new HttpError('Failed to search messages', 500) });
    open();

    type('flexi');
    pause();

    expect(status()).toHaveTextContent('The search did not run. Try again.');
  });

  it('says to wait when too many searches were made', () => {
    answer({ isError: true, error: new HttpError('Failed to search messages', 429) });
    open();

    type('flexi');
    pause();

    expect(status()).toHaveTextContent('Too many searches. Wait a moment and try again.');
  });

  it('hides the last matches while the reader types on', () => {
    answer(found(2));
    open();
    type('flexi');
    pause();

    type('flexi d');

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('Searching…');
  });

  it('opens a match’s topic and shuts', () => {
    answer(found(1));
    open();
    type('flexi');
    pause();

    fireEvent.click(within(screen.getByRole('listitem')).getByRole('link'));

    expect(pushState.mock.calls).toEqual([[null, '', `/community?topic=${OTHER_TOPIC}`]]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shuts when a match is opened', () => {
    answer(found(1));
    open();
    type('flexi');
    pause();

    fireEvent.click(within(screen.getByRole('listitem')).getByRole('link'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens with the search whose results are on screen, already asked', () => {
    answer(found(2));
    open('flexi');

    expect(field()).toHaveValue('flexi');
    expect(asked()).toBe('flexi');
    expect(status()).toHaveTextContent('2 matches found');
  });

  it('opens empty again after it was shut', () => {
    open();
    type('flexi');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    fireEvent.click(screen.getByRole('button', { name: 'Search messages' }));

    expect(field()).toHaveValue('');
  });
});
