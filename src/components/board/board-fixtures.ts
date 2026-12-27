/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardAuthor,
  BoardMemberRow,
  BoardMessageView,
  BoardTopicView,
  BoardViewer,
  BoardViewerState,
} from '@/lib/types/domain/board';
import type { BoardPictureView } from '@/lib/types/domain/board-picture';
import type { ReportedUserDto } from '@/lib/validation/abuse-report-schema';

/** Fixtures the board's component specs share. Not for production code. */

export const ANN: BoardAuthor = { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) };
export const BO: BoardAuthor = { id: 'b'.repeat(24), username: 'bo', avatarHash: 'e'.repeat(64) };

export const TOPIC_ID = 'c'.repeat(24);
export const MESSAGE_ID = 'd'.repeat(24);

export const boardViewerFixture = (overrides: Partial<BoardViewer> = {}): BoardViewer => ({
  id: BO.id,
  username: 'bo',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
  ...overrides,
});

export const boardMessageFixture = (
  overrides: Partial<BoardMessageView> = {}
): BoardMessageView => ({
  id: MESSAGE_ID,
  topicId: TOPIC_ID,
  isDescription: false,
  parentId: null,
  author: ANN,
  hidden: false,
  bodyHtml: '<p>Rain damage is just provenance.</p>',
  status: 'APPROVED',
  hasLink: false,
  upCount: 0,
  downCount: 0,
  myVote: 0,
  replyCount: 0,
  createdAt: '2026-12-17T15:33:00.000Z',
  attachment: null,
  pictures: [],
  ...overrides,
});

export const boardPictureFixture = (
  overrides: Partial<BoardPictureView> = {}
): BoardPictureView => ({
  id: 'e'.repeat(24),
  alt: 'A warped flexi disc',
  url: 'https://cdn.example/pictures/e/copy.webp',
  cardUrl: 'https://cdn.example/pictures/e/card.webp',
  width: 1200,
  height: 800,
  song: null,
  ...overrides,
});

export const boardTopicFixture = (overrides: Partial<BoardTopicView> = {}): BoardTopicView => ({
  id: TOPIC_ID,
  title: 'Flexi discs',
  category: 'RECORDS',
  accent: 'cyan',
  creator: ANN,
  replyCount: 3,
  createdAt: '2026-12-12T21:14:00.000Z',
  description: 'Thin, bendy, loud.',
  descriptionMessage: null,
  tags: ['flexi', '7-inch'],
  participants: [ANN, BO],
  participantCount: 2,
  ...overrides,
});

export const boardViewerStateFixture = (
  overrides: Partial<BoardViewerState> = {}
): BoardViewerState => ({
  viewer: boardViewerFixture(),
  unreadAnnouncements: 0,
  heldMessages: 0,
  archivedCategories: [],
  ...overrides,
});

/** A moderator as the admin's list is handed one. */
export const boardModeratorFixture = (
  username: string | null,
  userId = `id-${username}`
): BoardMemberRow => ({ userId, username, role: 'MODERATOR', removedAt: null });

/** A member removed from the board, as the admin's list is handed one. */
export const boardRemovedMemberFixture = (
  username: string | null,
  userId = `id-${username}`
): BoardMemberRow => ({ userId, username, role: 'MEMBER', removedAt: '2026-12-10T18:30:00.000Z' });

/** A member reported for abuse, as the admin's list is handed one. */
export const reportedMemberFixture = (
  overrides: Partial<ReportedUserDto> = {}
): ReportedUserDto => ({
  userId: 'a'.repeat(24),
  username: 'rowdy',
  email: 'rowdy@example.com',
  reportCount: 3,
  latestReportedAt: '2026-12-17T15:02:00.000Z',
  removedFromBoard: false,
  ...overrides,
});

interface ReportedMembersLoaded {
  data: { pages: Array<{ rows: ReportedUserDto[]; nextSkip: null }> };
  isPending: false;
  isError: false;
  hasNextPage: false;
  isFetchingNextPage: false;
}

/** What the reported-members query answers once `rows` have loaded as its only page. */
export const reportedMembersLoadedFixture = (rows: ReportedUserDto[]): ReportedMembersLoaded => ({
  data: { pages: [{ rows, nextSkip: null }] },
  isPending: false,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
});
