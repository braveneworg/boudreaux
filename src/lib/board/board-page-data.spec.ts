/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { QueryClient } from '@tanstack/react-query';

import type { BoardLocation } from '@/lib/board/board-paths';
import { queryKeys } from '@/lib/query-keys';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';

import { seedBoardPage } from './board-page-data';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { state: vi.fn(), resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-topic-service', () => ({
  BoardTopicService: { list: vi.fn(), open: vi.fn() },
}));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { page: vi.fn() },
}));

const FIRST = 'a'.repeat(24);
const NAMED = 'b'.repeat(24);
const USER = { id: 'c'.repeat(24), username: 'ann', role: 'user' };
const VIEWER: BoardViewer = {
  id: USER.id,
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};
const GUEST_STATE = {
  viewer: null,
  unreadAnnouncements: 0,
  heldMessages: 0,
  archivedCategories: [],
};
const TOPICS = { rows: [{ id: FIRST }, { id: NAMED }], nextSkip: null };
const TOPIC = { id: FIRST, title: 'First record' };
const MESSAGES = { rows: [{ id: 'd'.repeat(24) }], before: null };

const at = (location: Partial<BoardLocation> = {}): BoardLocation => ({
  topicId: null,
  view: null,
  q: '',
  pick: null,
  listFirst: false,
  ...location,
});

const seed = async (location: Partial<BoardLocation> = {}, user: typeof USER | null = null) => {
  const queryClient = new QueryClient();
  const defaultTopicId = await seedBoardPage(queryClient, user, at(location));

  return { queryClient, defaultTopicId };
};

describe('seedBoardPage', () => {
  beforeEach(() => {
    vi.mocked(BoardViewerService.state).mockResolvedValue(GUEST_STATE);
    vi.mocked(BoardViewerService.resolve).mockResolvedValue(VIEWER);
    vi.mocked(BoardTopicService.list).mockResolvedValue(TOPICS as never);
    vi.mocked(BoardTopicService.open).mockResolvedValue(TOPIC as never);
    vi.mocked(BoardMessageService.page).mockResolvedValue(MESSAGES as never);
  });

  it('seeds who is looking, under the key the board reads', async () => {
    const { queryClient } = await seed();

    expect(queryClient.getQueryData(queryKeys.board.viewer())).toEqual(GUEST_STATE);
    expect(vi.mocked(BoardViewerService.state).mock.calls).toEqual([[null]]);
  });

  it('seeds the first page of the trending topics, the list the board opens on', async () => {
    const { queryClient } = await seed();

    expect(queryClient.getQueryData(queryKeys.board.topics('trending', ''))).toEqual({
      pages: [TOPICS],
      pageParams: [0],
    });
    expect(vi.mocked(BoardTopicService.list).mock.calls).toEqual([
      [{ sort: 'trending', skip: 0, take: 20 }],
    ]);
  });

  it('seeds the topics with the tag the address names in their place', async () => {
    const pick = { kind: 'tag', value: 'flexi' } as const;

    const { queryClient, defaultTopicId } = await seed({ pick });

    expect(queryClient.getQueryData(queryKeys.board.topics('trending', '', pick))).toEqual({
      pages: [TOPICS],
      pageParams: [0],
    });
    expect(queryClient.getQueryData(queryKeys.board.topics('trending', ''))).toBeUndefined();
    expect(vi.mocked(BoardTopicService.list).mock.calls).toEqual([
      [{ sort: 'trending', skip: 0, take: 20, pick }],
    ]);
    expect(defaultTopicId).toBe(FIRST);
  });

  it('answers the first topic of that list as the one to open when the address names none', async () => {
    const { defaultTopicId } = await seed();

    expect(defaultTopicId).toBe(FIRST);
  });

  it('seeds that topic and its newest messages', async () => {
    const { queryClient } = await seed();

    expect(queryClient.getQueryData(queryKeys.board.topic(FIRST))).toEqual(TOPIC);
    expect(queryClient.getQueryData(queryKeys.board.messages(FIRST))).toEqual({
      pages: [MESSAGES],
      pageParams: [null],
    });
    expect(vi.mocked(BoardMessageService.page).mock.calls).toEqual([[FIRST, null, 30]]);
  });

  it('seeds the topic the address names in its place', async () => {
    const { queryClient, defaultTopicId } = await seed({ topicId: NAMED });

    expect(vi.mocked(BoardTopicService.open).mock.calls).toEqual([[NAMED, null]]);
    expect(queryClient.getQueryData(queryKeys.board.messages(NAMED))).toBeDefined();
    expect(queryClient.getQueryData(queryKeys.board.messages(FIRST))).toBeUndefined();
    expect(defaultTopicId).toBe(FIRST);
  });

  it('reads the topic and its messages as the signed-in reader may see them', async () => {
    await seed({}, USER);

    expect(vi.mocked(BoardViewerService.resolve).mock.calls).toEqual([[USER]]);
    expect(vi.mocked(BoardTopicService.open).mock.calls).toEqual([[FIRST, VIEWER]]);
    expect(vi.mocked(BoardMessageService.page).mock.calls).toEqual([[FIRST, VIEWER, 30]]);
  });

  it('seeds a topic that is gone as gone, and reads no messages for it', async () => {
    vi.mocked(BoardTopicService.open).mockResolvedValue(null);

    const { queryClient } = await seed({ topicId: NAMED });

    expect(queryClient.getQueryState(queryKeys.board.topic(NAMED))).toMatchObject({
      status: 'success',
      data: null,
    });
    expect(BoardMessageService.page).not.toHaveBeenCalled();
  });

  it.each(['announcements', 'held', 'search'] as const)(
    'reads no topic under the %s view, which shows none',
    async (view) => {
      const { queryClient, defaultTopicId } = await seed({ view, topicId: NAMED, q: 'tour' });

      expect(BoardTopicService.open).not.toHaveBeenCalled();
      expect(BoardMessageService.page).not.toHaveBeenCalled();
      expect(queryClient.getQueryData(queryKeys.board.topics('trending', ''))).toBeDefined();
      expect(defaultTopicId).toBe(FIRST);
    }
  );

  it('opens nothing on a board with no topics yet', async () => {
    vi.mocked(BoardTopicService.list).mockResolvedValue({ rows: [], nextSkip: null });

    const { defaultTopicId } = await seed();

    expect(defaultTopicId).toBeNull();
    expect(BoardTopicService.open).not.toHaveBeenCalled();
  });
});
