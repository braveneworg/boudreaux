/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_ANN,
  BOARD_FIXTURE_NOW as NOW,
  BOARD_MEMBER_VIEWER as member,
  boardAttachmentRecord,
  boardFailureOf,
  boardMessageRecord,
  boardPictureRecord,
  boardTopicRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardTopicService } from './board-topic-service';

// Starting a topic with a description (ADR-0039): what is stored of it, who
// waits for a moderator, and what the topic's header is sent. The rest of
// the topics' rules are in `board-topic-service.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-archive-repository', () => ({
  BoardArchiveRepository: { findArchivedPicks: vi.fn(async () => ({ tags: [], categories: [] })) },
}));
vi.mock('@/lib/repositories/board-topic-repository', () => ({
  BoardTopicRepository: {
    create: vi.fn(),
    createWithDescription: vi.fn(),
    count: vi.fn(async () => 0),
    countByCreatorSince: vi.fn(async () => 0),
    findListedById: vi.fn(),
    findDescription: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findParticipantIds: vi.fn(async () => []), findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { findByUser: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAuthorsByUsernames: vi.fn(), findAuthorsByIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(), findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findWaitingOf: vi.fn(), findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const PICTURE = 'd'.repeat(24);
const DRAFT = 'e'.repeat(24);
const FIGURE = `<figure data-picture="${PICTURE}" data-wrap="right" data-alt="The van"></figure>`;
const input = {
  title: 'Flexi discs',
  description: '<p>Who still <strong>presses</strong> them?</p>',
  category: 'RECORDS' as const,
  tags: [],
  attachmentId: null,
};
const attaching: BoardViewer = { ...member, attaches: 'held' };
const superUser: BoardViewer = { ...member, attaches: 'freely' };

const create = vi.mocked(BoardTopicRepository.create);
const createWithDescription = vi.mocked(BoardTopicRepository.createWithDescription);
const publish = vi.mocked(attachmentStore.publish);
const described = (): unknown => createWithDescription.mock.calls[0]?.[1];

beforeEach(() => {
  create.mockReset().mockResolvedValue(boardTopicRecord('plain'));
  createWithDescription.mockReset().mockImplementation(async (_topic, { status, bodyHtml }) => ({
    ...boardMessageRecord('m1', { status, bodyHtml, isDescription: true }),
    topic: boardTopicRecord('new'),
  }));
  vi.mocked(BoardMemberRepository.findAuthorsByUsernames).mockResolvedValue([]);
  vi.mocked(BoardPictureRepository.findWaitingOf).mockResolvedValue([boardPictureRecord(PICTURE)]);
  vi.mocked(BoardAttachmentRepository.findDraftOf).mockResolvedValue(
    boardAttachmentRecord({
      id: DRAFT,
      authorId: member.id,
      copyKey: 'copies/u1/a1/copy.mp4',
      reencodeStatus: 'succeeded',
    })
  );
});

describe('BoardTopicService.create, with a description', () => {
  it('stores its words as a message everyone sees at once, and none on the topic', async () => {
    await expect(BoardTopicService.create(member, input, NOW)).resolves.toMatchObject({
      id: 'new',
    });

    expect(createWithDescription.mock.calls[0]?.[0]).toMatchObject({ description: '' });
    expect(described()).toEqual({
      bodyHtml: input.description,
      bodyText: 'Who still presses them?',
      hasLink: false,
      status: 'APPROVED',
      attachmentId: null,
      pictures: [],
    });
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['', '<p>  </p>'])('stores no description when nothing is written: %j', async (blank) => {
    await BoardTopicService.create(member, { ...input, description: blank }, NOW);

    expect(create.mock.calls[0]?.[0]).toMatchObject({ title: 'Flexi discs', description: '' });
    expect(createWithDescription).not.toHaveBeenCalled();
  });

  it.each<[string, BoardViewer, string, number]>([
    ['holds a member’s', member, 'HELD', 0],
    ['shows a super user’s at once', superUser, 'APPROVED', 1],
  ])('%s picture in the description', async (_what, viewer, status, published) => {
    await BoardTopicService.create(viewer, { ...input, description: FIGURE }, NOW);

    expect(described()).toMatchObject({
      status,
      pictures: [{ pictureId: PICTURE, alt: 'The van', songFileId: null }],
    });
    expect(publish).toHaveBeenCalledTimes(published);
  });

  it('holds the description of a member who attached a file, with no words beside it', async () => {
    await BoardTopicService.create(
      attaching,
      { ...input, description: '', attachmentId: DRAFT },
      NOW
    );

    expect(described()).toMatchObject({ bodyText: '', status: 'HELD', attachmentId: DRAFT });
    expect(publish).not.toHaveBeenCalled();
  });

  it('has a super user’s file on the CDN before the topic is stored', async () => {
    await BoardTopicService.create(superUser, { ...input, attachmentId: DRAFT }, NOW);

    expect(described()).toMatchObject({ status: 'APPROVED', attachmentId: DRAFT });
    expect(publish.mock.invocationCallOrder[0]).toBeLessThan(
      createWithDescription.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('refuses a file from a member who may not attach, and stores nothing', async () => {
    const failure = await boardFailureOf(
      BoardTopicService.create(
        { ...member, attaches: 'never' },
        { ...input, attachmentId: DRAFT },
        NOW
      )
    );

    expect(failure.code).toBe('INVALID_INPUT');
    expect([create, createWithDescription].some(({ mock }) => mock.calls.length > 0)).toBe(false);
  });

  it('refuses a description that is too long, on its own field', async () => {
    const description = `<p>${'a'.repeat(601)}</p>`;

    await expect(
      boardFailureOf(BoardTopicService.create(member, { ...input, description }, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'Keep the description to 600 characters.',
      field: 'description',
    });
  });
});

describe('BoardTopicService.open, with a description', () => {
  beforeEach(() => {
    vi.mocked(BoardMemberRepository.findAuthorsByIds).mockResolvedValue([]);
    vi.mocked(BoardTopicRepository.findListedById).mockResolvedValue(
      boardTopicRecord('a', { description: '' })
    );
  });

  it('sends the description as the reader may see it', async () => {
    vi.mocked(BoardTopicRepository.findDescription).mockResolvedValueOnce(
      boardMessageRecord('m1', { status: 'HELD', author: BOARD_ANN, authorId: member.id })
    );

    const view = await BoardTopicService.open('a', member);

    expect(view).toMatchObject({
      description: '',
      descriptionMessage: { id: 'm1', status: 'HELD', bodyHtml: '<p>m1</p>', pictures: [] },
    });
    expect(vi.mocked(BoardTopicRepository.findDescription).mock.calls).toEqual([
      ['a', { id: member.id, isModerator: false }],
    ]);
  });

  it('sends none for a topic without one, or with one the reader may not see', async () => {
    vi.mocked(BoardTopicRepository.findDescription).mockResolvedValueOnce(null);

    await expect(BoardTopicService.open('a', null)).resolves.toMatchObject({
      descriptionMessage: null,
    });
  });
});
