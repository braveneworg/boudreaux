/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { auth } from '@/auth';
import {
  BOARD_READ_LIMIT,
  boardReadLimiter,
  SEARCH_LIMIT,
  searchLimiter,
} from '@/lib/config/rate-limit-tiers';
import { withAuth } from '@/lib/decorators/with-auth';
import { withRateLimit } from '@/lib/decorators/with-rate-limit';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import type { BoardSessionUser } from '@/lib/services/board-viewer-service';
import { loggers } from '@/lib/utils/logger';

/**
 * What the message board's read routes share (ADR-0032): the headers, the
 * refusals, the rate limit and the handling of a failure. A route file
 * states only what it reads and answers.
 */

/**
 * Never cached: a page of the board is one reader's (their own held
 * messages, their votes), and a hidden message must leave on the next read.
 */
const NO_STORE = { 'Cache-Control': 'private, no-store' } as const;

/** The limit a route counts against: the board's own, or the search tier. */
type BoardRouteTier = 'read' | 'search';

const READ_TIER = { limiter: boardReadLimiter, limit: BOARD_READ_LIMIT } as const;
const SEARCH_TIER = { limiter: searchLimiter, limit: SEARCH_LIMIT } as const;

type BoardRouteHandler<TParams> = (
  request: NextRequest,
  context: { params: Promise<TParams> }
) => Promise<NextResponse>;

/** A JSON answer that is never cached. */
export const boardJson = <T>(body: T, status = 200): NextResponse =>
  NextResponse.json(body, { status, headers: NO_STORE });

/**
 * Send the caller on to an address, never cached: where a file is depends
 * on who may see its message, and that changes.
 */
export const boardRedirect = (url: string): NextResponse =>
  new NextResponse(null, { status: 302, headers: { ...NO_STORE, Location: url } });

/** One answer for everything a caller may not read, so an id reveals nothing. */
export const boardNotFound = (): NextResponse => boardJson({ error: 'Not found' }, 404);

/** A query string of the wrong shape. */
export const boardInvalidQuery = (): NextResponse => boardJson({ error: 'Invalid query' }, 400);

/**
 * What a read that threw is answered: `403` for a moderator-only refusal a
 * service raised; for anything else `500` with nothing of its cause, which
 * is logged under `what`.
 */
const answerFailure = (what: string, error: unknown): NextResponse => {
  if (error instanceof BoardForbiddenError) {
    return boardJson({ error: 'Forbidden' }, 403);
  }

  loggers.board.error(`${what} read error`, error);

  return boardJson({ error: 'Internal server error' }, 500);
};

/**
 * A public, rate-limited read of the board. It reads no session itself: a
 * handler whose answer depends on who asks reads {@link boardCaller}. A
 * failure is answered by the board's one rule for them.
 *
 * @param what - What the route reads, for the log line of a failure.
 * @param handler - The read itself.
 * @param tier - The limit to count against; the board's own by default.
 */
export const boardReadRoute = <TParams = unknown>(
  what: string,
  handler: BoardRouteHandler<TParams>,
  tier: BoardRouteTier = 'read'
): ReturnType<ReturnType<typeof withRateLimit<TParams>>> => {
  const { limiter, limit } = tier === 'search' ? SEARCH_TIER : READ_TIER;

  return withRateLimit<TParams>(
    limiter,
    limit
  )(async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      return answerFailure(what, error);
    }
  });
};

/**
 * A rate-limited read of the board that only a signed-in member may ask
 * for, gated by `withAuth` as every protected route is: a guest is answered
 * `401` and a suspended account `403`, and each refusal is recorded in the
 * audit log. A failure is answered as {@link boardReadRoute} answers one.
 *
 * @param what - What the route reads, for the log line of a failure.
 * @param handler - The read, handed what the board reads of the member.
 */
export const boardMemberRoute = (
  what: string,
  handler: (user: BoardSessionUser) => Promise<NextResponse>
): ReturnType<ReturnType<typeof withRateLimit>> =>
  withRateLimit(
    boardReadLimiter,
    BOARD_READ_LIMIT
  )(
    withAuth(async (_request, _context, { user: { id, username, role } }) => {
      try {
        return await handler({ id, username, role });
      } catch (error) {
        return answerFailure(what, error);
      }
    })
  );

/** Who is calling a board route: a suspended account, or the user (`null` is a guest). */
export type BoardCaller = { banned: true } | { banned: false; user: BoardSessionUser | null };

/**
 * The caller of a board route whose answer depends on who asks: what the
 * board reads of the session's user, or a guest. A route answers a
 * suspended account itself, as not found, the way the page answers it; so
 * this says so and never throws.
 */
export const boardCaller = async (): Promise<BoardCaller> => {
  const session = await auth();
  const account = session?.user?.id ? session.user : null;
  if (account?.banned === true) {
    return { banned: true };
  }

  return {
    banned: false,
    user: account && { id: account.id, username: account.username, role: account.role },
  };
};
