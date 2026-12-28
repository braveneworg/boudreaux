/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_MESSAGES_PER_MINUTE, BOARD_TOPICS_PER_DAY } from '@/lib/constants/board';

import { RECORDS, VIDEOS } from '../phrases/catalogue';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Every row the bots left on the board, with its date. */
export interface AuditedRows {
  accounts: ReadonlyArray<{ id: string; username: string; at: Date }>;
  topics: ReadonlyArray<{ id: string; creatorId: string; at: Date }>;
  messages: ReadonlyArray<{
    id: string;
    topicId: string;
    authorId: string;
    parentId: string | null;
    at: Date;
    decidedAt: Date | null;
    text: string;
  }>;
  votes: ReadonlyArray<{ messageId: string; userId: string; at: Date }>;
}

/** The names no ordinary sentence has in it by chance: "Sorry" and "Everyday" are videos too. */
const TELLING_NAME = /\s|-/;
const NAMED = [...RECORDS, ...VIDEOS]
  .filter(({ name }) => TELLING_NAME.test(name) || name === 'Nyquil')
  .map(({ name, outBy }) => ({ name, out: new Date(outBy) }));

const datesOf = (rows: ReadonlyArray<{ id: string; at: Date }>): Map<string, number> =>
  new Map(rows.map(({ id, at }) => [id, at.getTime()]));

/** How many stretches of time hold more by one member than is allowed. */
const tooMany = (
  rows: ReadonlyArray<{ who: string; at: Date }>,
  stretch: number,
  most: number
): number =>
  [
    ...Map.groupBy(rows, ({ who, at }) => `${who} ${Math.floor(at.getTime() / stretch)}`).values(),
  ].filter(({ length }) => length > most).length;

/**
 * Checks the dates on the board against each rule they were planned by, on
 * the rows as they are stored.
 *
 * @returns A sentence for each rule that is broken, with how often it is.
 */
export const auditBoard = (
  { accounts, topics, messages, votes }: AuditedRows,
  now: Date
): string[] => {
  const accountAt = datesOf(accounts);
  const topicAt = datesOf(topics);
  // One that waited is on the board for everyone from when it was let through.
  const messageAt = datesOf(
    messages.map(({ id, at, decidedAt }) => ({
      id,
      at: decidedAt && decidedAt > at ? decidedAt : at,
    }))
  );
  /** Whether a row is older than what it needs. What is not the bots' own is not judged. */
  const isBefore = (at: Date, needed: number | undefined): boolean =>
    needed !== undefined && at.getTime() <= needed;
  const isFuture = ({ at }: { at: Date }): boolean => at > now;

  const findings: ReadonlyArray<[number, string]> = [
    [
      topics.filter(({ at, creatorId }) => isBefore(at, accountAt.get(creatorId))).length,
      'topics are older than the account that started them',
    ],
    [
      messages.filter(({ at, topicId }) => isBefore(at, topicAt.get(topicId))).length,
      'messages are older than their topic',
    ],
    [
      messages.filter(({ at, authorId }) => isBefore(at, accountAt.get(authorId))).length,
      'messages are older than their author’s account',
    ],
    [
      messages.filter(({ at, parentId }) => isBefore(at, messageAt.get(parentId ?? ''))).length,
      'replies are older than what they answer',
    ],
    [
      messages.filter(({ at, decidedAt }) => decidedAt !== null && decidedAt < at).length,
      'messages were decided on before they were posted',
    ],
    [
      votes.filter(({ at, messageId }) => isBefore(at, messageAt.get(messageId))).length,
      'votes are older than their message',
    ],
    [
      [accounts, topics, messages, votes].flatMap((rows) => rows.filter(isFuture)).length,
      'rows are dated in the future',
    ],
    [
      accounts.filter(({ username }) => !username.endsWith('-bot')).length,
      'usernames do not end in -bot',
    ],
    [
      messages.filter(({ at, text }) =>
        NAMED.some(({ name, out }) => at < out && text.includes(name))
      ).length,
      'messages name a record or a video before it was out',
    ],
    [
      tooMany(
        messages.map(({ authorId, at }) => ({ who: authorId, at })),
        MINUTE_MS,
        BOARD_MESSAGES_PER_MINUTE
      ),
      'minutes hold more posts by one member than the board allows',
    ],
    [
      tooMany(
        topics.map(({ creatorId, at }) => ({ who: creatorId, at })),
        DAY_MS,
        BOARD_TOPICS_PER_DAY
      ),
      'days hold more topics by one member than the board allows',
    ],
  ];

  return findings.filter(([count]) => count > 0).map(([count, what]) => `${count} ${what}`);
};
