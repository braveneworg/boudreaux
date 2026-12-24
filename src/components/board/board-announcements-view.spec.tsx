/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';

import { useBoardAnnouncementsQuery } from '@/hooks/queries/use-board-announcements-query';
import type { BoardAnnouncement, BoardViewerState } from '@/lib/types/domain/board';

import { BoardAnnouncementsView } from './board-announcements-view';
import { TOPIC_ID, boardViewerStateFixture } from './board-fixtures';

const markAnnouncementsRead = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/queries/use-board-announcements-query', () => ({
  useBoardAnnouncementsQuery: vi.fn(),
}));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({ markAnnouncementsRead }) }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const query = vi.mocked(useBoardAnnouncementsQuery);

const NOT_LOADING = 'New announcements are not loading right now.';

const announcement = (overrides: Partial<BoardAnnouncement> = {}): BoardAnnouncement => ({
  id: 'e'.repeat(24),
  message: 'New pressing ships Friday.',
  sentAt: '2026-12-16T18:00:00.000Z',
  unread: false,
  ...overrides,
});

/** What the read answers. With no `data` it has read nothing yet. */
const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
    isError: false,
    refetch: vi.fn(),
    ...state,
  } as never);
};

const renderView = (viewerState: BoardViewerState | undefined = boardViewerStateFixture()) =>
  render(<BoardAnnouncementsView viewerState={viewerState} topicId={TOPIC_ID} />);

beforeEach(() => {
  query.mockReset();
  markAnnouncementsRead.mockReset();
  markAnnouncementsRead.mockResolvedValue({ success: true, data: undefined });
  answer({ data: [] });
});

describe('BoardAnnouncementsView', () => {
  it('heads the view and links back to the topic that was open', () => {
    renderView();

    expect(screen.getByRole('heading', { level: 2, name: 'Announcements' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the topic' })).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}`
    );
  });

  it('lists what the label sent, newest first as it was answered', () => {
    answer({
      data: [
        announcement(),
        announcement({ id: 'f'.repeat(24), message: 'Tour dates are up.\nSee you there.' }),
      ],
    });

    const { container } = renderView();

    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('New pressing ships Friday.');
    expect(second).toHaveTextContent('Tour dates are up.');
    expect(container.querySelector('time')).toHaveAttribute('datetime', '2026-12-16T18:00:00.000Z');
  });

  it('marks the ones the reader has not seen', () => {
    answer({ data: [announcement({ unread: true }), announcement({ id: 'f'.repeat(24) })] });

    renderView(boardViewerStateFixture({ unreadAnnouncements: 1 }));

    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText('New')).toBeInTheDocument();
    expect(within(second).queryByText('New')).not.toBeInTheDocument();
  });

  it('records that the reader has opened them, once', async () => {
    answer({ data: [announcement({ unread: true })] });

    const { rerender } = renderView(boardViewerStateFixture({ unreadAnnouncements: 1 }));
    rerender(
      <BoardAnnouncementsView
        viewerState={boardViewerStateFixture({ unreadAnnouncements: 1 })}
        topicId={TOPIC_ID}
      />
    );

    await waitFor(() => expect(markAnnouncementsRead).toHaveBeenCalledTimes(1));
  });

  it('keeps the mark on an announcement after it is recorded as read', async () => {
    answer({ data: [announcement({ unread: true })] });
    const { rerender } = renderView(boardViewerStateFixture({ unreadAnnouncements: 1 }));

    answer({ data: [announcement({ unread: false })] });
    rerender(<BoardAnnouncementsView viewerState={boardViewerStateFixture()} topicId={TOPIC_ID} />);

    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('records nothing when there is nothing new', () => {
    answer({ data: [announcement()] });

    renderView();

    expect(markAnnouncementsRead).not.toHaveBeenCalled();
  });

  it('asks a guest to sign in, and reads nothing for them', () => {
    renderView(boardViewerStateFixture({ viewer: null }));

    expect(screen.getByText('Sign in to read the announcements.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/signin?callbackUrl=%2Fcommunity%3Fview%3Dannouncements'
    );
    expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ enabled: false });
  });

  it('says the announcements are loading', () => {
    answer({ data: undefined });

    renderView();

    expect(screen.getByRole('status', { name: 'Loading announcements' })).toBeInTheDocument();
  });

  it('says the announcements are loading while who is looking is not known yet', () => {
    render(<BoardAnnouncementsView viewerState={undefined} topicId={TOPIC_ID} />);

    expect(screen.getByRole('status', { name: 'Loading announcements' })).toBeInTheDocument();
    expect(screen.queryByText('Sign in to read the announcements.')).not.toBeInTheDocument();
  });

  it('says there are none yet', () => {
    renderView();

    expect(screen.getByText('No announcements yet')).toBeInTheDocument();
  });

  it('says they did not load', () => {
    answer({ isError: true });

    renderView();

    expect(screen.getByRole('alert')).toHaveTextContent('Announcements did not load.');
  });

  it('says at the pane’s foot that new announcements are not loading, and offers another try', () => {
    answer({ data: [announcement()], isError: true });

    renderView();

    const line = screen.getByRole('status');
    // Nothing reads the announcements again by itself, so the line promises no other try.
    expect(line.textContent).toBe(NOT_LOADING);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Outside the part that scrolls, so it shows wherever the reader is in the list.
    expect(screen.getByRole('listitem').closest('.overflow-y-auto')).not.toContainElement(line);
  });
});
