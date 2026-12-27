/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { inTrendingOrder, rankTrending } from '@/lib/board/board-trending';
import { toBoardAuthor, toBoardTopicRow } from '@/lib/board/board-views';
import {
  BOARD_PARTICIPANT_AVATARS,
  BOARD_TAGS_MAX,
  BOARD_TOPICS_PER_DAY,
  BOARD_TRENDING_CANDIDATES,
  BOARD_TRENDING_DAYS,
  boardAccentAt,
  normalizeBoardTag,
} from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type {
  BoardAuthor,
  BoardMessageView,
  BoardTopicListQuery,
  BoardTopicPage,
  BoardTopicRow,
  BoardTopicView,
  BoardViewer,
} from '@/lib/types/domain/board';
import type { BoardTopicWithCreatorRecord } from '@/lib/types/domain/board-records';
import type { CreateBoardTopicInput } from '@/lib/validation/board-schema';

import { BoardAttachmentFiles } from './board-attachment-files';
import { assertAllowedLanguage } from './board-language';
import { DESCRIPTION_BODY } from './board-message-body';
import { boardMessageContentOf } from './board-message-content';
import { assertPicksInUse } from './board-picks-in-use';
import { boardMessageViewsFor, boardReaderOf } from './board-reader-views';
import { assertCanTakePart, BoardRuleError } from './board-rules';

import type { BoardMessageContent } from './board-message-content';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_LIMIT_MESSAGE = `You can start ${BOARD_TOPICS_PER_DAY} topics a day. Try again tomorrow.`;

/** Tags as stored: tidied, without blanks or repeats, and no more than the board allows. */
const tidyTags = (tags: string[]): string[] =>
  [...new Set(tags.map(normalizeBoardTag).filter((tag) => tag !== ''))].slice(0, BOARD_TAGS_MAX);

/**
 * Whether tidying a tag took out more than its capitals and spaces: what is
 * left may then be a word nobody typed, as "recordé" leaves "record".
 */
const isRewritten = (tag: string): boolean =>
  normalizeBoardTag(tag) !== tag.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');

/**
 * One more than a page of the trending order: the most active topics of the
 * trending period first, then every other topic, newest first.
 */
const trendingRows = async (
  { skip, search }: BoardTopicListQuery,
  wanted: number,
  now: Date
): Promise<BoardTopicWithCreatorRecord[]> => {
  const since = new Date(now.getTime() - BOARD_TRENDING_DAYS * DAY_MS);
  const [messages, votes] = await Promise.all([
    BoardMessageRepository.countPublicByTopicSince(since),
    BoardVoteRepository.countByTopicSince(since),
  ]);
  const ranking = rankTrending(messages, votes, BOARD_TRENDING_CANDIDATES);
  const ranked = inTrendingOrder(
    await BoardTopicRepository.findListedByIds(ranking, search),
    ranking
  );
  const head = ranked.slice(skip, skip + wanted);
  if (head.length === wanted) {
    return head;
  }

  const rest = await BoardTopicRepository.findRun({
    newestFirst: true,
    skip: Math.max(0, skip - ranked.length),
    take: wanted - head.length,
    search,
    excludeIds: ranking,
  });

  return [...head, ...rest];
};

/** One more than a page of the topic list a reader asked for, in its order. */
const listRows = async (
  query: BoardTopicListQuery,
  now: Date
): Promise<BoardTopicWithCreatorRecord[]> => {
  const { sort, skip, take, search, pick } = query;
  const wanted = take + 1;
  if (pick) {
    return BoardTopicRepository.findPicked({ pick, skip, take: wanted, search });
  }

  return sort === 'trending'
    ? trendingRows(query, wanted, now)
    : BoardTopicRepository.findRun({ newestFirst: sort === 'recent', skip, take: wanted, search });
};

/** The first few people who posted in a topic, in the order they first did. */
const participantsOf = async (ids: string[]): Promise<BoardAuthor[]> => {
  const shown = ids.slice(0, BOARD_PARTICIPANT_AVATARS);
  const authors = await BoardMemberRepository.findAuthorsByIds(shown);
  const byId = new Map(authors.map((author) => [author.id, toBoardAuthor(author)]));

  return shown.flatMap((id) => byId.get(id) ?? []);
};

/** What a topic's creator wrote about it as a message, as the reader is sent it. */
const descriptionFor = async (
  topicId: string,
  viewer: BoardViewer | null
): Promise<BoardMessageView | null> => {
  const message = await BoardTopicRepository.findDescription(topicId, boardReaderOf(viewer));
  const [view] = message === null ? [] : await boardMessageViewsFor([message], viewer);

  return view ?? null;
};

/** Whether a new topic says nothing about itself: no words, picture or file. */
const isBlank = ({ words, media }: BoardMessageContent): boolean =>
  words.bodyText === '' && media.attachment === null && media.pictures.length === 0;

/**
 * The board's topics (ADR-0032): the list in each of its orders, a topic's
 * header, and starting one. Messages here are written for the member and
 * shown as is.
 */
export class BoardTopicService {
  /**
   * One page of the topic list. It reads one row more than the page holds,
   * which says whether another page follows without a count.
   *
   * @param now - The moment "the last seven days" is counted back from.
   */
  static async list(query: BoardTopicListQuery, now: Date = new Date()): Promise<BoardTopicPage> {
    const { skip, take } = query;
    const rows = await listRows(query, now);

    return {
      rows: rows.slice(0, take).map(toBoardTopicRow),
      nextSkip: rows.length > take ? skip + take : null,
    };
  }

  /**
   * A topic's header as its reader is sent it. Returns `null` for one the
   * list does not show. What its creator wrote about it is sent as any
   * message is: one awaiting approval only to them and the moderators, and a
   * removed creator's to nobody.
   */
  static async open(id: string, viewer: BoardViewer | null): Promise<BoardTopicView | null> {
    const topic = await BoardTopicRepository.findListedById(id);
    if (topic === null) {
      return null;
    }

    const [participantIds, descriptionMessage] = await Promise.all([
      BoardMessageRepository.findParticipantIds(id),
      descriptionFor(id, viewer),
    ]);

    return {
      ...toBoardTopicRow(topic),
      description: topic.creatorRemovedAt === null ? topic.description : '',
      descriptionMessage,
      participants: await participantsOf(participantIds),
      participantCount: participantIds.length,
    };
  }

  /**
   * Start a topic. Refuses a member who may not take part, one who already
   * started the day's limit, a word the language filter blocks in anything
   * they wrote, and a tag or category a moderator archived. The topic is
   * listed at once. What the member wrote about it, with the pictures and the
   * draft that go with it, is stored as a message, and waits for a moderator
   * when one would.
   *
   * @param now - The moment the day is counted back from.
   */
  static async create(
    viewer: BoardViewer,
    { title, description, category, tags, attachmentId }: CreateBoardTopicInput,
    now: Date = new Date()
  ): Promise<BoardTopicRow> {
    assertCanTakePart(viewer);

    const since = new Date(now.getTime() - DAY_MS);
    if (
      (await BoardTopicRepository.countByCreatorSince(viewer.id, since)) >= BOARD_TOPICS_PER_DAY
    ) {
      throw new BoardRuleError('LIMIT_EXCEEDED', DAILY_LIMIT_MESSAGE);
    }

    await assertAllowedLanguage([
      { name: 'The title', field: 'title', text: title },
      ...[...tags, ...tags.filter(isRewritten).map(normalizeBoardTag)].map((text) => ({
        name: 'A tag',
        field: 'tags',
        text,
      })),
    ]);
    const storedTags = tidyTags(tags);
    await assertPicksInUse(storedTags, category);
    const content = await boardMessageContentOf(
      viewer,
      { bodyHtml: description, attachmentId, parentId: null },
      DESCRIPTION_BODY
    );
    const data = {
      creatorId: viewer.id,
      title: title.replace(/\s+/g, ' ').trim(),
      description: '',
      category,
      tags: storedTags,
      accent: boardAccentAt(await BoardTopicRepository.count()),
    };
    const topic = isBlank(content)
      ? await BoardTopicRepository.create(data)
      : await BoardAttachmentFiles.topicStarted(data, content);

    return toBoardTopicRow(topic);
  }
}
