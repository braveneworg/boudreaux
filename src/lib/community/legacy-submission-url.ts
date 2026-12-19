/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The addresses community submissions had, answered by the proxy now that
 * the feature is gone. Links to them are in sent emails and shared posts,
 * so each is answered with a permanent redirect to the message board, which
 * took `/community` (ADR-0032), rather than a 404:
 *
 * - `/community/submissions` and every page under it
 * - `/community/<id>`, `/community/<id>/edit`, `/community/submit` and
 *   `/community/mine`, the addresses before the board took `/community`
 * - `/community?submission=<id>` and `/community?user=<name>`, the old
 *   community page's query on what is now the board's own address
 *
 * The proxy answers them rather than a page: a page under the root loading
 * boundary can only redirect in the browser, after it has answered 200,
 * and a shared link's preview needs the 308. Edge-safe: nothing here reads
 * the database.
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { BOARD_PATH } from '@/lib/board/board-paths';
import { isValidObjectId } from '@/lib/utils/validation/object-id';

const SUBMISSIONS_SECTION = '/community/submissions';

// A submission's first page, and its first edit page.
const OLD_SUBMISSION_PATH = /^\/community\/([^/]+)(\/edit)?$/;

// The form and the owner's list, before they moved under /submissions.
const OLD_STATIC_PAGES = new Set(['submit', 'mine']);

// The old community page's query: a deep link to a submission, or a user filter.
const OLD_QUERY = ['submission', 'user'] as const;

/** Whether a path is an address community submissions had. */
export const wasSubmissionAddress = (pathname: string): boolean => {
  if (pathname === SUBMISSIONS_SECTION || pathname.startsWith(`${SUBMISSIONS_SECTION}/`)) {
    return true;
  }

  const match = OLD_SUBMISSION_PATH.exec(pathname);
  if (match === null) {
    return false;
  }

  const [, segment, edit] = match;
  return isValidObjectId(segment) || (edit === undefined && OLD_STATIC_PAGES.has(segment));
};

const hasOldQuery = (searchParams: URLSearchParams): boolean =>
  OLD_QUERY.some((name) => Boolean(searchParams.get(name)));

/**
 * The proxy's answer for an address submissions had: a `308` to the
 * message board, carrying nothing of the old query. `null` for any other
 * address, which the proxy goes on to handle.
 */
export const legacySubmissionResponse = (request: NextRequest): NextResponse | null => {
  const { pathname, searchParams } = request.nextUrl;
  const moved =
    pathname === BOARD_PATH ? hasOldQuery(searchParams) : wasSubmissionAddress(pathname);

  return moved ? NextResponse.redirect(new URL(BOARD_PATH, request.nextUrl), 308) : null;
};
