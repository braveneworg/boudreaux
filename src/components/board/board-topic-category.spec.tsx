/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BOARD_CATEGORY_PAGE_SIZE } from '@/lib/constants/board';
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { BoardComposerProvider } from './board-composer';
import { boardViewerStateFixture } from './board-fixtures';
import { BoardTopicsPanel } from './board-topics-panel';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(() => ({
    data: { pages: [{ rows: [], nextSkip: null }] },
    isError: false,
    isPending: false,
  })),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

type EndSeen = (entries: IntersectionObserverEntry[]) => void;

/** What the list's end is watched by just now; empty once every category is listed. */
const endWatchers = new Set<EndSeen>();

/** The browser's watcher of what is in view, which here reports only when a spec says so. */
class EndWatcher {
  readonly root = null;
  readonly rootMargin = '';
  readonly scrollMargin = '';
  readonly thresholds: readonly number[] = [];
  readonly #seen: EndSeen;

  constructor(seen: EndSeen) {
    this.#seen = seen;
  }

  observe(): void {
    endWatchers.add(this.#seen);
  }

  disconnect(): void {
    endWatchers.delete(this.#seen);
  }

  unobserve(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

/** Scrolls the list to its end, as far as the list can tell: its end comes into view. */
const scrollToTheEnd = (): void => {
  const [seen] = endWatchers;
  if (seen === undefined) {
    throw new Error('Nothing watches the end of the list.');
  }
  // Only the two fields the list's watcher reads; a browser's entry holds the boxes too.
  const inView = { isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry;
  act(() => seen([inView]));
};

const categoryButton = (): HTMLElement => screen.getByRole('combobox', { name: 'Category' });
const searchField = (): HTMLElement => screen.getByRole('combobox', { name: 'Search categories' });
const listed = (): (string | null)[] =>
  screen.getAllByRole('option').map(({ textContent }) => textContent);

/** Waits for the list to be gone, as it is once a category is chosen or Escape is pressed. */
const theListIsGone = async (): Promise<void> => {
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
};

/** Starts a topic as a member, while some categories are archived, and opens its category list. */
const openTheList = async (archivedCategories: BoardCategory[] = []): Promise<void> => {
  const viewerState = boardViewerStateFixture({ archivedCategories });
  render(
    <BoardComposerProvider viewerState={viewerState}>
      <BoardTopicsPanel
        viewerState={viewerState}
        topicId={null}
        openTopicId={null}
        view={null}
        shownInOneColumn
      />
    </BoardComposerProvider>,
    { wrapper: createQueryWrapper() }
  );
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));
  await userEvent.click(categoryButton());
};

/** The pages that follow the first when every category is offered, or all but a few. */
const LATER_PAGES = Math.ceil(BOARD_CATEGORIES.length / BOARD_CATEGORY_PAGE_SIZE) - 1;

/** Scrolls to the end of the list once for each page it has yet to add. */
const listThemAll = (): void => {
  Array.from({ length: LATER_PAGES }).forEach(scrollToTheEnd);
};

beforeEach(() => {
  endWatchers.clear();
  vi.stubGlobal('IntersectionObserver', EndWatcher);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the categories a new topic may have', () => {
  it('are listed a page at first, General before the others', async () => {
    await openTheList();

    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE);
    expect(listed().at(0)).toBe('General');
  });

  it('go on by a page each time the list is scrolled to its end', async () => {
    await openTheList();

    scrollToTheEnd();
    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE * 2);

    scrollToTheEnd();
    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE * 3);
  });

  it('are all listed in the end, and the end is watched no longer', async () => {
    await openTheList();

    listThemAll();

    expect(listed()).toHaveLength(BOARD_CATEGORIES.length);
    expect(endWatchers.size).toBe(0);
  });

  it('are all listed when End is pressed, which goes to the last of them', async () => {
    await openTheList();

    await userEvent.keyboard('{End}');

    expect(listed()).toHaveLength(BOARD_CATEGORIES.length);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Radio & Charts');
  });

  it('are all listed when the command key is pressed with the down arrow, as for End', async () => {
    await openTheList();

    await userEvent.keyboard('{Meta>}{ArrowDown}{/Meta}');

    expect(listed()).toHaveLength(BOARD_CATEGORIES.length);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Radio & Charts');
  });

  it('stand under headings', async () => {
    await openTheList();
    listThemAll();

    const live = within(screen.getByRole('group', { name: 'Live' })).getAllByRole('option');
    expect(live.map(({ textContent }) => textContent)).toEqual([
      'Live Shows',
      'Tour Dates',
      'House Shows',
      'Festivals',
    ]);
  });

  it('leave out one a moderator archived', async () => {
    await openTheList(['MERCH']);
    listThemAll();

    expect(listed()).toHaveLength(BOARD_CATEGORIES.length - 1);
    expect(listed()).not.toContain('Merch');
  });

  it('leave out a heading that has none left', async () => {
    await openTheList(['REVIEWS', 'INTERVIEWS', 'RADIO_AND_CHARTS']);
    listThemAll();

    // The last heading but Talk, and the last category under it: the list is at its end.
    const before = within(screen.getByRole('group', { name: 'Video and art' }));
    expect(before.getByRole('option', { name: 'Zines & Print' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Talk' })).not.toBeInTheDocument();
  });

  it('are narrowed to the ones a typed term finds, the last of the list among them', async () => {
    await openTheList();

    await userEvent.type(searchField(), 'radio');

    expect(listed()).toEqual(['Radio & Charts']);
  });

  it('start from the first page again when the term changes', async () => {
    await openTheList();
    scrollToTheEnd();

    // Twenty-one labels hold an "o", which is more than a page.
    await userEvent.type(searchField(), 'o');

    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE);
  });

  it('say so when the term finds none', async () => {
    await openTheList();

    await userEvent.type(searchField(), 'zzz');

    expect(screen.queryAllByRole('option')).toEqual([]);
    expect(screen.getByText('No category matches “zzz”.')).toBeInTheDocument();
  });

  it('are all offered again by a list opened anew', async () => {
    await openTheList();
    await userEvent.type(searchField(), 'radio');
    await userEvent.keyboard('{Escape}');
    await theListIsGone();

    await userEvent.click(categoryButton());

    expect(searchField()).toHaveValue('');
    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE);
  });
});

describe('the button that opens the categories', () => {
  it('says that the list is open, and which box holds it', async () => {
    await openTheList();

    // The open list hides the rest of the page from a role query, its button included.
    const button = screen.getByRole('combobox', { name: 'Category', hidden: true });
    const box = document.getElementById(button.getAttribute('aria-controls') ?? '');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(box).toContainElement(screen.getByRole('listbox'));
  });

  it('says that the list is shut once it is', async () => {
    await openTheList();
    await userEvent.keyboard('{Escape}');
    await theListIsGone();

    expect(categoryButton()).toHaveAttribute('aria-expanded', 'false');
    expect(categoryButton()).not.toHaveAttribute('aria-controls');
  });
});

describe('the category chosen for a new topic', () => {
  it('is General until another is chosen', async () => {
    await openTheList();
    await userEvent.keyboard('{Escape}');
    await theListIsGone();

    expect(categoryButton()).toHaveTextContent('General');
  });

  it('is the one pressed, which closes the list', async () => {
    await openTheList();

    await userEvent.click(screen.getByRole('option', { name: 'Vinyl' }));

    await theListIsGone();
    expect(categoryButton()).toHaveTextContent('Vinyl');
  });

  it('is the first one found when Enter is pressed after a term', async () => {
    await openTheList();

    await userEvent.type(searchField(), 'zines{Enter}');

    await theListIsGone();
    expect(categoryButton()).toHaveTextContent('Zines & Print');
  });

  it('is marked in the list when it is opened again', async () => {
    await openTheList();
    await userEvent.click(screen.getByRole('option', { name: 'Vinyl' }));
    await theListIsGone();

    await userEvent.click(categoryButton());

    const marked = screen.getAllByRole('option', { checked: true });
    expect(marked.map(({ textContent }) => textContent)).toEqual(['Vinyl']);
  });

  it('is kept when Enter is pressed in a list opened again', async () => {
    await openTheList();
    await userEvent.click(screen.getByRole('option', { name: 'Vinyl' }));
    await theListIsGone();

    await userEvent.click(categoryButton());
    await userEvent.keyboard('{Enter}');

    await theListIsGone();
    expect(categoryButton()).toHaveTextContent('Vinyl');
  });

  it('is listed and marked in a list opened again when it stands past the first page', async () => {
    await openTheList();
    await userEvent.type(searchField(), 'folk punk{Enter}');
    await theListIsGone();

    await userEvent.click(categoryButton());

    // Folk Punk is the 21st: the pages up to it are the first two.
    expect(listed()).toHaveLength(BOARD_CATEGORY_PAGE_SIZE * 2);
    const marked = screen.getAllByRole('option', { checked: true });
    expect(marked.map(({ textContent }) => textContent)).toEqual(['Folk Punk']);
  });
});
