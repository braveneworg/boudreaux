/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_ANN,
  BOARD_FIXTURE_NOW as NOW,
  BOARD_MEMBER_VIEWER as member,
  boardFailureOf,
  boardMessageRecord,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';

// Posting a message with pictures in it (ADR-0039): whose are held, and what
// is stored. The rest of posting is in `board-message-post.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: {
    create: vi.fn(),
    findById: vi.fn(),
    countByAuthorSince: vi.fn(async () => 0),
  },
}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: { findListedById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({ BoardVoteRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findWaitingOf: vi.fn() },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const PICTURE = 'd'.repeat(24);
const FIGURE = `<figure data-picture="${PICTURE}" data-wrap="right" data-alt="The van"></figure>`;
const input = { topicId: 't1', parentId: null, bodyHtml: FIGURE, attachmentId: null };

const create = vi.mocked(BoardMessageRepository.create);

beforeEach(() => {
  create
    .mockReset()
    .mockImplementation(async (data) => boardMessageRecord('m9', { ...data, author: BOARD_ANN }));
  vi.mocked(BoardMessageRepository.countByAuthorSince).mockResolvedValue(0);
  vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValue([]);
  vi.mocked(BoardTopicRepository.findListedById).mockResolvedValue({ id: 't1' } as never);
  vi.mocked(BoardPictureRepository.findWaitingOf).mockResolvedValue([boardPictureRecord(PICTURE)]);
});

describe('BoardMessageService.post, with a picture', () => {
  it.each<[string, Partial<BoardViewer>, string]>([
    ['a member no moderator let attach', { attaches: 'never' }, 'HELD'],
    ['a member whose attachments are held', { attaches: 'held' }, 'HELD'],
    ['a super user', { attaches: 'freely' }, 'APPROVED'],
    ['a moderator', { attaches: 'freely', isModerator: true }, 'APPROVED'],
  ])('stores the message of %s, %o, as %s', async (_who, standing, status) => {
    await BoardMessageService.post({ ...member, ...standing }, input, NOW);

    expect(create.mock.calls[0]?.[0]).toMatchObject({ status });
  });

  it('stores a picture with no words beside it, and claims it with what it shows', async () => {
    const view = await BoardMessageService.post(member, input, NOW);

    expect(create.mock.calls[0]?.[0]).toMatchObject({
      bodyHtml: `<figure data-picture="${PICTURE}" data-wrap="right"></figure>`,
      bodyText: '',
    });
    expect(create.mock.calls[0]?.slice(1)).toEqual([
      null,
      [{ pictureId: PICTURE, alt: 'The van', songFileId: null }],
    ]);
    expect(view.pictures.map(({ id, alt }) => [id, alt])).toEqual([[PICTURE, 'The van']]);
  });

  it('holds a super user’s message for a link in it all the same', async () => {
    await BoardMessageService.post(
      { ...member, attaches: 'freely' },
      { ...input, bodyHtml: `${FIGURE}<p>see www.example.com</p>` },
      NOW
    );

    expect(create.mock.calls[0]?.[0]).toMatchObject({ status: 'HELD', hasLink: true });
  });

  it('stores nothing that names a picture its author does not have waiting', async () => {
    vi.mocked(BoardPictureRepository.findWaitingOf).mockResolvedValue([]);

    await expect(
      boardFailureOf(BoardMessageService.post(member, input, NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
    expect(create).not.toHaveBeenCalled();
  });
});
