/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardAuthorRecord,
  BoardMessageInTopicRecord,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';

import type { AssertExact } from './drift';
import type { Prisma } from '@prisma/client';

/**
 * The query shapes the board repositories share (ADR-0031), each bound to
 * its hand-written record by a drift guard: `pnpm run typecheck` fails if a
 * record and the payload its shape returns ever disagree.
 */

/** What a board read carries of a user; the email never leaves the server. */
export const boardAuthorSelect = {
  id: true,
  username: true,
  email: true,
} as const satisfies Prisma.UserSelect;

type _AuthorDrift = AssertExact<
  BoardAuthorRecord,
  Prisma.UserGetPayload<{ select: typeof boardAuthorSelect }>
>;
const _authorDrift: _AuthorDrift = true;

/** A message with its author. */
export const boardAuthorInclude = {
  author: { select: boardAuthorSelect },
} as const satisfies Prisma.BoardMessageInclude;

type _WithAuthorDrift = AssertExact<
  BoardMessageWithAuthorRecord,
  Prisma.BoardMessageGetPayload<{ include: typeof boardAuthorInclude }>
>;
const _withAuthorDrift: _WithAuthorDrift = true;

/** A message with its author and its topic's title: a search or queue row. */
export const boardInTopicInclude = {
  ...boardAuthorInclude,
  topic: { select: { title: true } },
} as const satisfies Prisma.BoardMessageInclude;

type _InTopicDrift = AssertExact<
  BoardMessageInTopicRecord,
  Prisma.BoardMessageGetPayload<{ include: typeof boardInTopicInclude }>
>;
const _inTopicDrift: _InTopicDrift = true;

/** Newest message first. The id breaks a tie between two written in the same instant. */
export const boardNewestFirst: Prisma.BoardMessageOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'desc' },
];

/** Oldest message first, with the same tie-break. */
export const boardOldestFirst: Prisma.BoardMessageOrderByWithRelationInput[] = [
  { createdAt: 'asc' },
  { id: 'asc' },
];
