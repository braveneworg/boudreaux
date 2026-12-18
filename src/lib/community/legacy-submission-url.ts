/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The addresses submissions used to have, answered by the proxy.
 *
 * A submission first had a page of its own at `/community/<id>`; ADR-0030
 * made it a deep link on the community page. Then the message board took
 * `/community` (ADR-0031) and the community page, its form, the owner's
 * list and the edit pages moved under `/community/submissions`. Links to
 * the old addresses are in sent emails and shared posts, so each is
 * answered with a permanent redirect to where it lives now:
 *
 * - `/community/<id>` to `/community/submissions?submission=<id>`
 * - `/community/submit` to `/community/submissions/submit`
 * - `/community/mine` to `/community/submissions/mine`
 * - `/community/<id>/edit` to `/community/submissions/<id>/edit`
 *
 * - `/community?submission=<id>` to `/community/submissions?submission=<id>`
 * - `/community?user=<name>` to `/community/submissions?user=<name>`
 *
 * The last two are the message board's own address with the community
 * page's old query. The proxy answers them rather than the board's page: a
 * page under the root loading boundary can only redirect in the browser,
 * after it has answered 200, and a shared link's preview needs the 308.
 *
 * Edge-safe: nothing here reads the database. Whether the id names a
 * submission its reader may see is the destination's question.
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { BOARD_PATH } from '@/lib/board/board-paths';
import {
  MY_SUBMISSIONS_PATH,
  SUBMISSION_PARAM,
  SUBMISSIONS_PATH,
  SUBMIT_PATH,
  submissionDeepLink,
  submissionEditPath,
} from '@/lib/community/community-paths';
import { isValidObjectId } from '@/lib/utils/validation/object-id';

// One path segment after `/community` — never the message board itself.
const COMMUNITY_SEGMENT_PATH = /^\/community\/([^/]+)$/;

// A submission's old edit page.
const OLD_EDIT_PATH = /^\/community\/([^/]+)\/edit$/;

/** The static pages that sat directly under `/community`, and where each lives now. */
const MOVED_PAGES = new Map([
  ['submit', SUBMIT_PATH],
  ['mine', MY_SUBMISSIONS_PATH],
]);

/** The segment in a `/community/<segment>` path, or `null` for any other path. */
const communityPageSegment = (pathname: string): string | null =>
  COMMUNITY_SEGMENT_PATH.exec(pathname)?.[1] ?? null;

/**
 * Where an address submissions used to have lives now, or `null` for a
 * path that was never one of them. Only an id is taken for a submission: a
 * static page added under `/community` is never mistaken for one.
 */
export const movedSubmissionPath = (pathname: string): string | null => {
  const editId = OLD_EDIT_PATH.exec(pathname)?.[1];
  if (editId !== undefined) {
    return isValidObjectId(editId) ? submissionEditPath(editId) : null;
  }

  const segment = communityPageSegment(pathname);
  if (segment === null) {
    return null;
  }

  return (
    MOVED_PAGES.get(segment) ?? (isValidObjectId(segment) ? submissionDeepLink(segment) : null)
  );
};

// The community page's two parameters, in the order its addresses were built.
const MOVED_PARAMS = ['user', SUBMISSION_PARAM] as const;

/**
 * Where a `/community` address with the community page's old query lives
 * now: the old deep link and the old user filter, on the submissions page.
 * `null` for the message board's own address, whatever else its query
 * holds. Nothing but the two parameters is carried over.
 */
export const movedCommunityQuery = (searchParams: URLSearchParams): string | null => {
  const query = new URLSearchParams();

  MOVED_PARAMS.forEach((name) => {
    const value = searchParams.get(name);
    if (value) {
      query.set(name, value);
    }
  });

  return query.size === 0 ? null : `${SUBMISSIONS_PATH}?${query.toString()}`;
};

/**
 * The proxy's answer for an address submissions used to have: a `308` to
 * where it lives now, carrying nothing else of the old query. `null` for
 * any other address, which the proxy goes on to handle.
 */
export const legacySubmissionResponse = (request: NextRequest): NextResponse | null => {
  const { pathname, searchParams } = request.nextUrl;
  const movedTo =
    pathname === BOARD_PATH ? movedCommunityQuery(searchParams) : movedSubmissionPath(pathname);

  return movedTo === null ? null : NextResponse.redirect(new URL(movedTo, request.nextUrl), 308);
};
