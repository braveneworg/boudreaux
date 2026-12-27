/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { SITE_HEADER_HEIGHT } from '@/components/header/header-height';
import { useBoardAnnouncementsQuery } from '@/hooks/queries/use-board-announcements-query';
import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import { useBoardHeldQuery } from '@/hooks/queries/use-board-held-query';
import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import { useBoardTopicQuery } from '@/hooks/queries/use-board-topic-query';
import { useBoardViewerQuery } from '@/hooks/queries/use-board-viewer-query';
import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { Board } from './board';
import {
  TOPIC_ID,
  boardMessageFixture,
  boardTopicFixture,
  boardViewerFixture,
  boardViewerStateFixture,
} from './board-fixtures';
import { useBoardStream } from './use-board-stream';

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() }));

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => searchParams.current,
}));
vi.mock('@/hooks/queries/use-board-announcements-query', () => ({
  useBoardAnnouncementsQuery: vi.fn(),
}));
vi.mock('@/hooks/queries/use-board-attaching-query', () => ({ useBoardAttachingQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-board-held-query', () => ({ useBoardHeldQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-board-message-search-query', () => ({
  useBoardMessageSearchQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('@/hooks/queries/use-board-topic-query', () => ({ useBoardTopicQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-board-viewer-query', () => ({ useBoardViewerQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({ submitAbuseReportAction: vi.fn() }));
vi.mock('@/components/board/board-emoji-picker', () => ({ BoardEmojiPicker: () => null }));
// The event stream is the browser's; `use-board-stream.spec.tsx` covers what the hook does.
vi.mock('./use-board-stream', () => ({ useBoardStream: vi.fn() }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const OTHER_TOPIC = '9'.repeat(24);
const topicQuery = vi.mocked(useBoardTopicQuery);

const answered = (data: unknown): never =>
  ({
    data,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }) as never;

const at = (query: string): void => {
  searchParams.current = new URLSearchParams(query);
};

const moderator = boardViewerStateFixture({ viewer: boardViewerFixture({ isModerator: true }) });

/** The board mounts its composer, which reads the draft attachment through the query client. */
const renderBoard = (defaultTopicId: string | null = TOPIC_ID) =>
  render(<Board defaultTopicId={defaultTopicId} />, { wrapper: createQueryWrapper() });

beforeEach(() => {
  at('');
  vi.mocked(useBoardViewerQuery).mockReturnValue(answered(boardViewerStateFixture()));
  vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(
    answered({ pages: [{ rows: [boardTopicFixture()], nextSkip: null }] })
  );
  vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue(
    answered({ pages: [{ rows: [boardMessageFixture()], before: null }] })
  );
  vi.mocked(useBoardAnnouncementsQuery).mockReturnValue(answered([]));
  vi.mocked(useBoardHeldQuery).mockReturnValue(answered([]));
  vi.mocked(useBoardAttachingQuery).mockReturnValue(answered([]));
  vi.mocked(useBoardMessageSearchQuery).mockReturnValue(answered({ total: 0, rows: [] }));
  topicQuery.mockReset();
  topicQuery.mockImplementation((id) =>
    answered(id === null ? undefined : boardTopicFixture({ id }))
  );
});

describe('Board', () => {
  it('marks the page as the board, which the end-to-end tests look for', () => {
    const { container } = renderBoard();

    expect(container.firstElementChild).toHaveAttribute('data-board');
  });

  // What the frame is, and where its panels and its foot go, is
  // `board-frame.spec.tsx`'s to prove.
  it('fills the window below the site header, at each of the header’s heights', () => {
    const { container } = renderBoard();

    expect(container.firstElementChild).toHaveClass(...SITE_HEADER_HEIGHT.windowBelow.split(' '));
  });

  it('holds the board’s event stream, so what others write shows as it comes in', () => {
    renderBoard();

    expect(useBoardStream).toHaveBeenCalledTimes(1);
  });

  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = renderBoard();

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('opens the first topic when the address names none', () => {
    renderBoard();

    expect(topicQuery.mock.calls.at(-1)?.[0]).toBe(TOPIC_ID);
    expect(screen.getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeInTheDocument();
  });

  it('opens the topic the address names', () => {
    at(`topic=${OTHER_TOPIC}`);

    renderBoard();

    expect(topicQuery.mock.calls.at(-1)?.[0]).toBe(OTHER_TOPIC);
  });

  it('marks the topic on screen in the list', () => {
    renderBoard();

    expect(screen.getByRole('link', { name: /Flexi discs/ })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('shows the topic list alone on a narrow screen until a topic is asked for', () => {
    renderBoard();

    expect(screen.getByRole('complementary', { name: 'Topics' })).not.toHaveClass('hidden');
    expect(screen.getByRole('region', { name: 'Messages' })).toHaveClass('hidden', 'md:flex');
    expect(screen.getByRole('contentinfo')).toHaveClass('hidden', 'md:block');
  });

  it('shows the topic alone on a narrow screen once the address names it', () => {
    at(`topic=${TOPIC_ID}`);

    renderBoard();

    expect(screen.getByRole('complementary', { name: 'Topics' })).toHaveClass('hidden', 'md:flex');
    expect(screen.getByRole('region', { name: 'Messages' })).not.toHaveClass('hidden');
    expect(screen.getByRole('contentinfo')).not.toHaveClass('hidden');
  });

  it('shows the topic list on a narrow screen when the address puts it first, and keeps the topic open', () => {
    at(`topic=${OTHER_TOPIC}&tag=flexi&list=first`);

    renderBoard();

    expect(screen.getByRole('complementary', { name: 'Topics' })).not.toHaveClass('hidden');
    expect(screen.getByRole('region', { name: 'Messages' })).toHaveClass('hidden', 'md:flex');
    expect(topicQuery.mock.calls.at(-1)?.[0]).toBe(OTHER_TOPIC);
  });

  it('offers the field for a message in the topic on screen', async () => {
    renderBoard();

    expect(await screen.findByRole('textbox', { name: 'Message Flexi discs' })).toBeInTheDocument();
  });

  it('shows the announcements in place of the topic, which is then not read', () => {
    at(`topic=${TOPIC_ID}&view=announcements`);

    renderBoard();

    expect(screen.getByRole('heading', { level: 2, name: 'Announcements' })).toBeInTheDocument();
    expect(topicQuery.mock.calls.at(-1)?.[0]).toBeNull();
    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
  });

  it('shows a moderator the messages awaiting approval', () => {
    vi.mocked(useBoardViewerQuery).mockReturnValue(answered(moderator));
    at('view=held');

    renderBoard();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Awaiting approval' })
    ).toBeInTheDocument();
  });

  it('shows a moderator who can attach', () => {
    vi.mocked(useBoardViewerQuery).mockReturnValue(answered(moderator));
    at('view=attaching');

    renderBoard();

    expect(screen.getByRole('heading', { level: 2, name: 'Who can attach' })).toBeInTheDocument();
  });

  it('shows the results of the search the address names', () => {
    at('view=search&q=flexi');

    renderBoard();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Messages matching “flexi”' })
    ).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search messages' })).toHaveValue('flexi');
  });

  it('says no topic is open on a board that has none yet', () => {
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(
      answered({ pages: [{ rows: [], nextSkip: null }] })
    );

    renderBoard(null);

    expect(screen.getByText('No topic is open')).toBeInTheDocument();
    expect(
      screen.getByText('Open one from the list, or start one with Create.')
    ).toBeInTheDocument();
    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
  });
});
