/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { TOPIC_ID } from './board-fixtures';
import { BoardMainHeader } from './board-main-header';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-board-message-search-query', () => ({
  useBoardMessageSearchQuery: () => ({ data: undefined, isPending: true, isError: false }),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));

const pushState = vi.spyOn(globalThis.history, 'pushState');

const search = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search messages' });

beforeEach(() => {
  pushState.mockReset();
});

describe('BoardMainHeader', () => {
  it('heads the page with the live chat heading image', () => {
    render(<BoardMainHeader topicId={null} q="" />, { wrapper: createQueryWrapper() });

    expect(screen.getByRole('heading', { level: 1, name: 'Live chat' })).toBeInTheDocument();
  });

  it('opens the results for what was typed, keeping the open topic to come back to', async () => {
    render(<BoardMainHeader topicId={TOPIC_ID} q="" />, { wrapper: createQueryWrapper() });

    await userEvent.type(search(), ' @ann ');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(pushState.mock.calls).toEqual([
      [null, '', `/community?topic=${TOPIC_ID}&view=search&q=%40ann`],
    ]);
  });

  it('searches on Enter too', async () => {
    render(<BoardMainHeader topicId={null} q="" />, { wrapper: createQueryWrapper() });

    await userEvent.type(search(), 'flexi{Enter}');

    expect(pushState.mock.calls).toEqual([[null, '', '/community?view=search&q=flexi']]);
  });

  it('searches for nothing when nothing is typed', async () => {
    render(<BoardMainHeader topicId={null} q="" />, { wrapper: createQueryWrapper() });

    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(pushState).not.toHaveBeenCalled();
  });

  it('shows the search that is open', () => {
    render(<BoardMainHeader topicId={null} q="flexi" />, { wrapper: createQueryWrapper() });

    expect(search()).toHaveValue('flexi');
  });

  it('says what the search takes', () => {
    render(<BoardMainHeader topicId={null} q="" />, { wrapper: createQueryWrapper() });

    expect(search()).toHaveAttribute('placeholder', 'Search messages or @username');
  });

  it('opens the search dialog from its button, with the search that is open', async () => {
    render(<BoardMainHeader topicId={TOPIC_ID} q="flexi" />, { wrapper: createQueryWrapper() });

    await userEvent.click(screen.getByRole('button', { name: 'Search messages' }));

    expect(
      within(screen.getByRole('dialog', { name: 'Search' })).getByRole('searchbox')
    ).toHaveValue('flexi');
  });

  it('keeps a search made in the dialog out of the address', async () => {
    render(<BoardMainHeader topicId={TOPIC_ID} q="flexi" />, { wrapper: createQueryWrapper() });
    await userEvent.click(screen.getByRole('button', { name: 'Search messages' }));

    await userEvent.type(
      within(screen.getByRole('dialog', { name: 'Search' })).getByRole('searchbox'),
      ' discs{Enter}'
    );

    expect(pushState).not.toHaveBeenCalled();
  });

  it('opens the abuse report from its button', async () => {
    render(<BoardMainHeader topicId={null} q="" />, { wrapper: createQueryWrapper() });

    await userEvent.click(screen.getByRole('button', { name: 'Report abuse' }));

    expect(await screen.findByRole('dialog', { name: 'Report abuse' })).toBeInTheDocument();
  });
});
