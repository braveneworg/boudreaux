/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import type { BoardMessageView, BoardTopicRow } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageList } from './board-message-list';
import { enterFromAbove, enterFromTheRight } from './board-motion';
import { BoardThread } from './board-thread';
import { BoardTopicList } from './board-topic-list';

// Which rows each list brings in. How they move is in `board-motion.spec.ts`.

vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./board-motion', async (original) => ({
  ...(await original<object>()),
  enterFromAbove: vi.fn(),
  enterFromTheRight: vi.fn(),
}));
vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/board-picture-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const read = (rows: object[]): never =>
  ({
    data: { pages: [{ rows }] },
    isError: false,
    isPending: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }) as never;

const message = (id: string, words: string): BoardMessageView =>
  boardMessageFixture({ id, bodyHtml: `<p>${words}</p>` });

const topic = (id: string, title: string, createdAt: string): BoardTopicRow => ({
  id,
  title,
  category: 'RECORDS',
  accent: 'cyan',
  creator: null,
  tags: [],
  replyCount: 0,
  createdAt,
});

/** The words of each row an entrance was run on. */
const brought = (enter: typeof enterFromAbove | typeof enterFromTheRight): Array<string | null> =>
  vi.mocked(enter).mock.calls.map(([row]) => row.textContent);

describe('a message that arrives in the open topic', () => {
  it('is brought in from the right, and nothing that was there', () => {
    const list = <BoardMessageList topicId="t1" viewer={boardViewerFixture()} mentionNames={[]} />;
    vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue(read([message('m1', 'First')]));
    const { rerender } = render(list, { wrapper: createBoardComposerWrapper() });
    expect(enterFromTheRight).not.toHaveBeenCalled();

    vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue(
      read([message('m1', 'First'), message('m2', 'Second')])
    );
    rerender(<BoardMessageList topicId="t1" viewer={boardViewerFixture()} mentionNames={[]} />);

    expect(brought(enterFromTheRight)).toEqual([expect.stringContaining('Second')]);
  });
});

describe('a topic that is started while the list is open', () => {
  const old = topic('t1', 'Flexi discs', '2026-12-17T10:00:00.000Z');
  const older = topic('t0', 'Zine swap', '2026-12-16T10:00:00.000Z');
  const list = (): React.ReactElement => (
    <BoardTopicList sort="trending" search="" pick={null} openTopicId={null} />
  );

  it('is brought in from above, wherever its order puts it', () => {
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(read([old]));
    const { rerender } = render(list());

    const started = topic('t2', 'Tape trading', '2026-12-18T10:00:00.000Z');
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(read([old, started]));
    rerender(list());

    expect(brought(enterFromAbove)).toEqual([expect.stringContaining('Tape trading')]);
  });

  it('does not slide in one that came with the next page, though it is newer than those before it', () => {
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(read([older]));
    const { rerender } = render(list());
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue({
      ...(read([older]) as object),
      data: { pages: [{ rows: [older] }, { rows: [old] }] },
    } as never);

    rerender(list());

    expect(screen.getByText('Flexi discs')).toBeInTheDocument();
    expect(enterFromAbove).not.toHaveBeenCalled();
  });

  it('is not mistaken for one that rose into the list', () => {
    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(read([old]));
    const { rerender } = render(list());

    vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(read([older, old]));
    rerender(list());

    expect(screen.getByText('Zine swap')).toBeInTheDocument();
    expect(enterFromAbove).not.toHaveBeenCalled();
  });
});

describe('a reply that arrives in an open thread', () => {
  const thread = (replies: BoardMessageView[] | undefined): React.ReactElement => (
    <BoardThread
      parent={message('m1', 'First')}
      viewer={null}
      mentionNames={[]}
      repliesQuery={{
        data: replies,
        isPending: replies === undefined,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      }}
    />
  );

  it('is brought in from the right, once the thread has been read', () => {
    const { rerender } = render(thread(undefined), { wrapper: createBoardComposerWrapper() });
    rerender(thread([message('r1', 'A reply')]));
    expect(enterFromTheRight).not.toHaveBeenCalled();

    rerender(thread([message('r1', 'A reply'), message('r2', 'Another')]));

    expect(brought(enterFromTheRight)).toEqual([expect.stringContaining('Another')]);
  });
});
