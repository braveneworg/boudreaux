/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardCategory } from '@/lib/constants/board';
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

/** The categories offered to a member who starts a topic while some are archived. */
const offeredWith = async (archivedCategories: BoardCategory[]): Promise<(string | null)[]> => {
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
  await userEvent.click(screen.getByRole('combobox', { name: 'Category' }));

  return screen.getAllByRole('option').map(({ textContent }) => textContent);
};

describe('the categories a new topic may have', () => {
  it('are all of them while none is archived', async () => {
    const offered = await offeredWith([]);

    expect(offered).toHaveLength(10);
  });

  it('leave out one a moderator archived', async () => {
    const offered = await offeredWith(['TRADES']);

    expect(offered).toHaveLength(9);
    expect(offered).not.toContain('Trades');
  });
});
