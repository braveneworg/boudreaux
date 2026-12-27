/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf, toPartialRow, toRow } from '@fakefour/data-models';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { BOARD_CATEGORIES } from '@/lib/constants/board';
import { dataModel } from '@/lib/mongoose';
import type {
  ArchivedContentRecord,
  ArchivedMessageRecord,
  ArchivedPickRecord,
  ArchivedTopicRecord,
  BoardArchivedPickRecord,
  BoardArchiveSearch,
} from '@/lib/types/domain/board-archive';
import type { BoardAuthorRecord } from '@/lib/types/domain/board-records';

import { boardArchiveMatching } from './_internal/board-archive-search-filter';
import { authorsById } from './_internal/board-rows';
import { isUnset } from './_internal/filter-kit';
import { readFullPage } from './_internal/read-full-page';
import { repository } from './_internal/repository';

const TOPIC_FIELDS = ['id', 'title', 'creatorId', 'archivedAt', 'archivedBy'] as const;
const MESSAGE_FIELDS = [
  'id',
  'topicId',
  'parentId',
  'authorId',
  'bodyText',
  'archivedAt',
  'archivedBy',
  'threadArchivedAt',
  'topicArchivedAt',
] as const;

/** The last archived first. The id breaks a tie, so a page never repeats or drops a row. */
const lastArchivedFirst = { archivedAt: -1, _id: -1 } as const;

/** One found row, before what it says is read. */
interface ArchiveHit {
  _id: unknown;
  kind: 'topic' | 'message';
}

/** The stages that find one model's archived rows and leave what the two are sorted by. */
const hitsOf = (kind: ArchiveHit['kind'], filter: object) => [
  { $match: filter },
  { $project: { archivedAt: 1, kind: { $literal: kind } } },
];

const idsOf = (hits: ArchiveHit[], kind: ArchiveHit['kind']): string[] =>
  hits.filter((hit) => hit.kind === kind).map(({ _id }) => String(_id));

const readTopics = async (ids: string[]) => {
  const stored = await dataModel('boardTopic')
    .find({ _id: { $in: ids } }, projectionOf(TOPIC_FIELDS))
    .lean();
  return stored.map((topic) => toPartialRow('boardTopic', topic, TOPIC_FIELDS));
};

const readMessages = async (ids: string[]) => {
  const stored = await dataModel('boardMessage')
    .find({ _id: { $in: ids } }, projectionOf(MESSAGE_FIELDS))
    .lean();
  return stored.map((message) => toPartialRow('boardMessage', message, MESSAGE_FIELDS));
};

type TopicRow = Awaited<ReturnType<typeof readTopics>>[number];
type MessageRow = Awaited<ReturnType<typeof readMessages>>[number];
type Users = ReadonlyMap<string, BoardAuthorRecord>;

/** Who archived a row and when, or `null` for one restored since it was found. */
const stampOf = (
  { archivedAt, archivedBy }: Pick<TopicRow, 'archivedAt' | 'archivedBy'>,
  users: Users
): Pick<ArchivedTopicRecord, 'archivedAt' | 'archivedBy'> | null =>
  archivedAt && { archivedAt, archivedBy: users.get(archivedBy ?? '')?.username ?? null };

const archivedWithin = ({
  topicArchivedAt,
  threadArchivedAt,
}: MessageRow): ArchivedMessageRecord['archivedWithin'] => {
  if (topicArchivedAt !== null) {
    return 'topic';
  }

  return threadArchivedAt === null ? null : 'thread';
};

/** The found rows as the archive lists them, in the order found, without any whose author is not stored. */
const withContent = async (hits: ArchiveHit[]): Promise<ArchivedContentRecord[]> => {
  const messages = await readMessages(idsOf(hits, 'message'));
  const topics = await readTopics([
    ...idsOf(hits, 'topic'),
    ...messages.map(({ topicId }) => topicId),
  ]);
  const users = await authorsById(
    [
      ...topics.flatMap(({ creatorId, archivedBy }) => [creatorId, archivedBy]),
      ...messages.flatMap(({ authorId, archivedBy }) => [authorId, archivedBy]),
    ].filter((id) => id !== null)
  );
  const topicOf = new Map(topics.map((topic) => [topic.id, topic]));
  const messageOf = new Map(messages.map((message) => [message.id, message]));

  const topicRecord = (id: string): ArchivedTopicRecord[] => {
    const topic = topicOf.get(id);
    const author = users.get(topic?.creatorId ?? '');
    const stamp = topic && stampOf(topic, users);

    return topic && author && stamp
      ? [{ kind: 'topic', id, title: topic.title, author, ...stamp }]
      : [];
  };
  const messageRecord = (id: string): ArchivedMessageRecord[] => {
    const message = messageOf.get(id);
    const topic = topicOf.get(message?.topicId ?? '');
    const author = users.get(message?.authorId ?? '');
    const stamp = message && stampOf(message, users);

    return message && topic && author && stamp
      ? [
          {
            kind: 'message',
            id,
            topicTitle: topic.title,
            bodyText: message.bodyText,
            isReply: message.parentId !== null,
            archivedWithin: archivedWithin(message),
            author,
            ...stamp,
          },
        ]
      : [];
  };

  return hits.flatMap<ArchivedContentRecord>(({ _id, kind }) =>
    kind === 'topic' ? topicRecord(String(_id)) : messageRecord(String(_id))
  );
};

/** A stored tag or category as a pick. None for a category the board no longer has. */
const pickOf = ({ kind, value }: BoardArchivedPickRecord): BoardTopicPick | null => {
  if (kind === 'tag') {
    return { kind, value };
  }

  const category = BOARD_CATEGORIES.find((known) => known === value);

  return category === undefined ? null : { kind, value: category };
};

/**
 * Data-access layer for the archive page: what moderators archived and may
 * restore. It takes no reader, because only moderators may ask; the service
 * refuses anyone else. Declared through `repository()` (ADR-0037), so every
 * method's failure leaves as a `DataError`.
 */
export const BoardArchiveSearchRepository = repository({
  /**
   * A page of the archived topics and messages a term finds, in one list,
   * the last archived first. A message that went with its topic or thread
   * is not listed by itself: restoring that brings it back.
   */
  findPage: async ({
    search,
    skip,
    take,
  }: BoardArchiveSearch): Promise<ArchivedContentRecord[]> => {
    const { topics, messages } = await boardArchiveMatching(search);

    return readFullPage(
      { skip, take },
      async (offset, limit) =>
        dataModel('boardTopic').aggregate<ArchiveHit>([
          ...hitsOf('topic', topics),
          {
            $unionWith: {
              coll: dataModel('boardMessage').collection.name,
              pipeline: hitsOf('message', messages),
            },
          },
          { $sort: lastArchivedFirst },
          { $skip: offset },
          { $limit: limit },
        ]),
      withContent
    );
  },

  /** Every archived tag and category, the last archived first, without those deleted for good. */
  findPicks: async (): Promise<ArchivedPickRecord[]> => {
    const stored = await dataModel('boardArchivedPick')
      .find(isUnset('deletedAt'))
      .sort(lastArchivedFirst)
      .lean();
    const rows = stored.map((row) => toRow('boardArchivedPick', row));
    const users = await authorsById(rows.map(({ archivedBy }) => archivedBy));

    return rows.flatMap((row) => {
      const pick = pickOf(row);

      return pick === null
        ? []
        : [
            {
              pick,
              archivedAt: row.archivedAt,
              archivedBy: users.get(row.archivedBy)?.username ?? null,
            },
          ];
    });
  },
});
