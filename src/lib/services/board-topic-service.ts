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
import type { BoardCategory } from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type {
  BoardAuthor,
  BoardTopicListQuery,
  BoardTopicPage,
  BoardTopicRow,
  BoardTopicView,
  BoardTopicWithCreatorRecord,
  BoardViewer,
} from '@/lib/types/domain/board';

import { assertCanTakePart, BoardRuleError } from './board-rules';

/** What a member fills in to start a topic. */
export interface CreateBoardTopicInput {
  title: string;
  description: string;
  category: BoardCategory;
  tags: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_LIMIT_MESSAGE = `You can start ${BOARD_TOPICS_PER_DAY} topics a day. Try again tomorrow.`;

/** Tags as stored: tidied, without blanks or repeats, and no more than the board allows. */
const tidyTags = (tags: string[]): string[] =>
  [...new Set(tags.map(normalizeBoardTag).filter((tag) => tag !== ''))].slice(0, BOARD_TAGS_MAX);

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

/** The first few people who posted in a topic, in the order they first did. */
const participantsOf = async (ids: string[]): Promise<BoardAuthor[]> => {
  const shown = ids.slice(0, BOARD_PARTICIPANT_AVATARS);
  const authors = await BoardMemberRepository.findAuthorsByIds(shown);
  const byId = new Map(authors.map((author) => [author.id, toBoardAuthor(author)]));

  return shown.flatMap((id) => byId.get(id) ?? []);
};

/**
 * The board's topics (ADR-0031): the list in each of its orders, a topic's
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
    const { sort, skip, take, search } = query;
    const wanted = take + 1;
    const rows =
      sort === 'trending'
        ? await trendingRows(query, wanted, now)
        : await BoardTopicRepository.findRun({
            newestFirst: sort === 'recent',
            skip,
            take: wanted,
            search,
          });

    return {
      rows: rows.slice(0, take).map(toBoardTopicRow),
      nextSkip: rows.length > take ? skip + take : null,
    };
  }

  /**
   * A topic's header. Returns `null` for one the list does not show. What a
   * removed creator wrote about it is not shown, as none of their messages are.
   */
  static async open(id: string): Promise<BoardTopicView | null> {
    const topic = await BoardTopicRepository.findListedById(id);
    if (topic === null) {
      return null;
    }

    const participantIds = await BoardMessageRepository.findParticipantIds(id);

    return {
      ...toBoardTopicRow(topic),
      description: topic.creatorRemovedAt === null ? topic.description : '',
      tags: topic.tags,
      participants: await participantsOf(participantIds),
      participantCount: participantIds.length,
    };
  }

  /**
   * Start a topic. Refuses a member who may not take part, and one who
   * already started the day's limit.
   *
   * @param now - The moment the day is counted back from.
   */
  static async create(
    viewer: BoardViewer,
    { title, description, category, tags }: CreateBoardTopicInput,
    now: Date = new Date()
  ): Promise<BoardTopicRow> {
    assertCanTakePart(viewer);

    const since = new Date(now.getTime() - DAY_MS);
    if (
      (await BoardTopicRepository.countByCreatorSince(viewer.id, since)) >= BOARD_TOPICS_PER_DAY
    ) {
      throw new BoardRuleError('LIMIT_EXCEEDED', DAILY_LIMIT_MESSAGE);
    }

    const topic = await BoardTopicRepository.create({
      creatorId: viewer.id,
      title: title.replace(/\s+/g, ' ').trim(),
      description: description.trim(),
      category,
      tags: tidyTags(tags),
      accent: boardAccentAt(await BoardTopicRepository.count()),
    });

    return toBoardTopicRow(topic);
  }
}
