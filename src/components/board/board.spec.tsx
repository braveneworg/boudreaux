/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { useBoardAnnouncementsQuery } from '@/hooks/queries/use-board-announcements-query';
import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import { useBoardHeldQuery } from '@/hooks/queries/use-board-held-query';
import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import { useBoardTopicQuery } from '@/hooks/queries/use-board-topic-query';
import { useBoardViewerQuery } from '@/hooks/queries/use-board-viewer-query';
import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';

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

vi.mock('next/navigation', () => ({ useSearchParams: () => searchParams.current }));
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
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({}) }));
// The event stream is the browser's; `use-board-stream.spec.tsx` covers what the hook does.
vi.mock('./use-board-stream', () => ({ useBoardStream: vi.fn() }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const OTHER_TOPIC = '9'.repeat(24);
const topicQuery = vi.mocked(useBoardTopicQuery);

const answered = (data: unknown): never =>
  ({
    data,
    isPending: false,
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
    const { container } = render(<Board defaultTopicId={TOPIC_ID} />);

    expect(container.firstElementChild).toHaveAttribute('data-board');
  });

  it('holds the board’s event stream, so what others write shows as it comes in', () => {
    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(useBoardStream).toHaveBeenCalledTimes(1);
  });

  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = render(<Board defaultTopicId={TOPIC_ID} />);

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('opens the first topic when the address names none', () => {
    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(topicQuery.mock.calls.at(-1)?.[0]).toBe(TOPIC_ID);
    expect(screen.getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeInTheDocument();
  });

  it('opens the topic the address names', () => {
    at(`topic=${OTHER_TOPIC}`);

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(topicQuery.mock.calls.at(-1)?.[0]).toBe(OTHER_TOPIC);
  });

  it('marks the topic on screen in the list', () => {
    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(screen.getByRole('link', { name: /Flexi discs/ })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('shows the topic list alone on a narrow screen until a topic is asked for', () => {
    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(screen.getByRole('complementary', { name: 'Topics' })).not.toHaveClass('hidden');
    expect(screen.getByRole('region', { name: 'Messages' })).toHaveClass('hidden', 'md:flex');
    expect(screen.getByRole('contentinfo')).toHaveClass('hidden', 'md:block');
  });

  it('shows the topic alone on a narrow screen once the address names it', () => {
    at(`topic=${TOPIC_ID}`);

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(screen.getByRole('complementary', { name: 'Topics' })).toHaveClass('hidden', 'md:flex');
    expect(screen.getByRole('region', { name: 'Messages' })).not.toHaveClass('hidden');
    expect(screen.getByRole('contentinfo')).not.toHaveClass('hidden');
  });

  // The root layout turns the page behind the board the bar's tan below
  // `md`, and only where the bar is there to meet it.
  it('says the bar under the board shows from md alone while the topic list is up', () => {
    const { container } = render(<Board defaultTopicId={TOPIC_ID} />);

    expect(container.firstElementChild).toHaveAttribute('data-board-composer-bar', 'from-md');
  });

  it('says the bar under the board shows everywhere once a topic is asked for', () => {
    at(`topic=${TOPIC_ID}`);

    const { container } = render(<Board defaultTopicId={TOPIC_ID} />);

    expect(container.firstElementChild).toHaveAttribute('data-board-composer-bar', 'everywhere');
  });

  it('offers the field for a message in the topic on screen', async () => {
    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(await screen.findByRole('textbox', { name: 'Message Flexi discs' })).toBeInTheDocument();
  });

  it('shows the announcements in place of the topic, which is then not read', () => {
    at(`topic=${TOPIC_ID}&view=announcements`);

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Announcements' })).toBeInTheDocument();
    expect(topicQuery.mock.calls.at(-1)?.[0]).toBeNull();
    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
  });

  it('shows a moderator the messages awaiting approval', () => {
    vi.mocked(useBoardViewerQuery).mockReturnValue(answered(moderator));
    at('view=held');

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Awaiting approval' })
    ).toBeInTheDocument();
  });

  it('shows a moderator who can attach', () => {
    vi.mocked(useBoardViewerQuery).mockReturnValue(answered(moderator));
    at('view=attaching');

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Who can attach' })).toBeInTheDocument();
  });

  it('shows the results of the search the address names', () => {
    at('view=search&q=flexi');

    render(<Board defaultTopicId={TOPIC_ID} />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Messages matching “flexi”' })
    ).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search messages' })).toHaveValue('flexi');
  });

  it('says no topic is open on a board that has none yet', () => {
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(
      answered({ pages: [{ rows: [], nextSkip: null }] })
    );

    render(<Board defaultTopicId={null} />);

    expect(screen.getByText('No topic is open')).toBeInTheDocument();
    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
  });
});
