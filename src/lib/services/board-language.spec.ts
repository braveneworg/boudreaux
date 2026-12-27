/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText, decodeTexts } from '@/lib/language-filter/encoded-text';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { LabelNameRepository } from '@/lib/repositories/label-name-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { SEXUAL_WORD, SLUR } from '@/test-utils/blocked-words';
import {
  BOARD_ANN,
  BOARD_FIXTURE_NOW as NOW,
  BOARD_MEMBER_VIEWER as member,
  boardMessageRecord,
  boardPictureRecord,
  boardTopicRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardMessageService } from './board-message-service';
import { BoardLanguageError } from './board-rules';
import { BoardTopicService } from './board-topic-service';

// What a member may not write on the board. Which words those are is
// `language-filter.spec.ts`'s; here, every place a member writes is read,
// nothing refused is stored, and the member is told what to change.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/label-name-repository', () => ({
  LabelNameRepository: { findContaining: vi.fn() },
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
  },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { create: vi.fn(), countByAuthorSince: vi.fn(async () => 0) },
}));
vi.mock('@/lib/repositories/board-vote-repository', () => ({
  BoardVoteRepository: { findByUser: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findAuthorsByUsernames: vi.fn(async (names: string[]) =>
      names.includes(`${SEXUAL_WORD}_dale77`)
        ? [{ id: 'u7', username: `${SEXUAL_WORD}_dale77` }]
        : []
    ),
  },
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
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));

const PICTURE = 'd'.repeat(24);
const createMessage = vi.mocked(BoardMessageRepository.create);
const createTopic = vi.mocked(BoardTopicRepository.create);
const labelNames = vi.mocked(LabelNameRepository.findContaining);

const post = (bodyHtml: string, viewer: BoardViewer = member): Promise<unknown> =>
  BoardMessageService.post(
    viewer,
    { topicId: 't1', parentId: null, bodyHtml, attachmentId: null },
    NOW
  );

const start = (written: { title?: string; description?: string; tags?: string[] }) =>
  BoardTopicService.create(
    member,
    {
      title: 'Flexi discs',
      description: '',
      category: 'RECORDS',
      tags: [],
      attachmentId: null,
      ...written,
    },
    NOW
  );

const refusalOf = async (write: Promise<unknown>): Promise<BoardLanguageError> => {
  const error: unknown = await write.then(
    () => null,
    (thrown: unknown) => thrown
  );
  if (!(error instanceof BoardLanguageError)) {
    throw new Error(`Not refused for its language: ${String(error)}`);
  }

  return error;
};

beforeEach(() => {
  labelNames.mockReset().mockResolvedValue([]);
  createMessage
    .mockReset()
    .mockImplementation(async (data) => boardMessageRecord('m9', { ...data, author: BOARD_ANN }));
  createTopic.mockReset().mockResolvedValue(boardTopicRecord('t9'));
  vi.mocked(BoardTopicRepository.findListedById).mockResolvedValue({ id: 't1' } as never);
  vi.mocked(BoardPictureRepository.findWaitingOf).mockResolvedValue([boardPictureRecord(PICTURE)]);
});

describe('a message with a blocked word', () => {
  it('is refused, naming a hateful word, and not stored', async () => {
    const refusal = await refusalOf(
      post(`<p>you ${SLUR.slice(0, 1)}<em>${SLUR.slice(1)}</em></p>`)
    );

    expect(refusal).toMatchObject({
      code: 'INVALID_INPUT',
      field: 'bodyHtml',
      message: `Your message contains “${SLUR}”, which we don’t allow here because it can be abusive, harmful or hateful.`,
    });
    expect(createMessage).not.toHaveBeenCalled();
  });

  it('says another thing of sexual language, which is not hate speech', async () => {
    const refusal = await refusalOf(post(`<p>nice ${SEXUAL_WORD}</p>`));

    expect(refusal.message).toBe(
      `Your message contains “${SEXUAL_WORD}”. Sexual language isn’t allowed here.`
    );
  });

  it('is refused from a moderator and an admin too', async () => {
    const admin: BoardViewer = { ...member, isAdmin: true, isModerator: true, attaches: 'freely' };

    await expect(refusalOf(post(`<p>${SLUR}</p>`, admin))).resolves.toBeInstanceOf(
      BoardLanguageError
    );
  });

  it.each([
    [
      'what a picture shows',
      `<figure data-picture="${PICTURE}" data-alt="a ${SLUR}"></figure>`,
      `The description of a picture contains “${SLUR}”`,
    ],
    [
      'where a link leads',
      `<p><a href="https://example.com/you%2D${SLUR}">this</a></p>`,
      `A link’s address contains “${SLUR}”`,
    ],
  ])('is refused for %s', async (_place, bodyHtml, said) => {
    const refusal = await refusalOf(post(bodyHtml));

    expect(refusal.message).toContain(said);
  });

  it.each([
    [
      'swearing',
      `<p>${decodeText('SG9seSBzaGl0LCB0aGF0IGZ1Y2tpbmcgcnVsZXMsIHlvdSBtb3RoZXJmdWNrZXI=')}</p>`,
    ],
    ['a mention of a member who is there', `<p>ask @${SEXUAL_WORD}_dale77 about it</p>`],
    ['a link whose address cannot be decoded', '<p><a href="https://example.com/%E0%A4">x</a></p>'],
  ])('is not what %s is', async (_what, bodyHtml) => {
    await post(bodyHtml);

    expect(createMessage).toHaveBeenCalledTimes(1);
    expect(labelNames).not.toHaveBeenCalled();
  });
});

describe('the label’s own artists and releases', () => {
  it('are allowed by name, whatever the name holds', async () => {
    labelNames.mockImplementation(async (word) =>
      word === SEXUAL_WORD ? [`${SEXUAL_WORD} Robin Revival`] : [`${SLUR} Machine`]
    );

    await post(`<p>${SEXUAL_WORD} robin revival played ${SLUR} Machine</p>`);

    expect(createMessage).toHaveBeenCalledTimes(1);
    expect(labelNames.mock.calls).toEqual([[SLUR], [SEXUAL_WORD]]);
  });

  it('do not let the word through beside the name', async () => {
    labelNames.mockResolvedValue([`${SLUR} Machine`]);

    const refusal = await refusalOf(post(`<p>${SLUR} Machine, you ${SLUR}</p>`));

    expect(refusal.message).toContain(`“${SLUR}”`);
    expect(createMessage).not.toHaveBeenCalled();
  });
});

describe('a topic with a blocked word', () => {
  const DOTTED_SLUR = [...SLUR].join('.');

  it.each([
    ['title', { title: `No ${SLUR}s` }, 'title', `The title contains “${SLUR}s”`],
    ['tag', { tags: ['flexi', `#${DOTTED_SLUR}`] }, 'tags', `A tag contains “${DOTTED_SLUR}”`],
    [
      'description',
      { description: `<p>${SLUR}</p>` },
      'description',
      `The description contains “${SLUR}”`,
    ],
  ])('is refused for its %s, on that field', async (_part, written, field, said) => {
    const refusal = await refusalOf(start(written));

    expect(refusal.field).toBe(field);
    expect(refusal.message).toContain(said);
    expect(createTopic).not.toHaveBeenCalled();
    expect(BoardTopicRepository.createWithDescription).not.toHaveBeenCalled();
  });

  it.each([`${SEXUAL_WORD}é`, `${SLUR}中`, `#${SLUR}é`, `${'x'.repeat(19)}-${SEXUAL_WORD}4`])(
    'is refused for the tag %s, which would be stored as a blocked word',
    async (tag) => {
      const refusal = await refusalOf(start({ tags: [tag] }));

      expect(refusal.field).toBe('tags');
      expect(createTopic).not.toHaveBeenCalled();
    }
  );

  it('allows a tag that names a band, though it is stored in lower case', async () => {
    await start({ tags: decodeTexts(['RGlja3M=', 'VGhlIFZpYnJhdG9ycw==', 'I0RvZ2d5c3R5bGU=']) });

    expect(createTopic).toHaveBeenCalledTimes(1);
  });

  it('does not read two tags as one phrase', async () => {
    await start({ tags: decodeTexts(['ZmF0', 'cGln']) });

    expect(createTopic).toHaveBeenCalledTimes(1);
  });
});
