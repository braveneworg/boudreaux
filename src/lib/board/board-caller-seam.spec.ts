/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appSources, moduleNamingsOf } from '@/test-utils/app-sources';
import type { AppSource } from '@/test-utils/app-sources';

/**
 * Scans of the app's sources for a way round `boardCallerRoute`, the seam
 * where a board route learns who is calling and a suspended account is
 * answered not found.
 *
 * The type does most of it: a handler given to `boardCallerRoute` holds a
 * user or a guest, never a caller who might be suspended. What the type
 * cannot reach is a route that goes round the seam and asks for itself,
 * and so has a check of its own to forget. That is what these search for.
 *
 * They are searches of text, and each says below what it searches for. A
 * name put together at run time is not found. A comment that quotes one of
 * the names is found: reword it.
 *
 * What they do not find:
 * - a module outside `app/api/board` that reads the session and hands a
 *   board route the user;
 * - a route of the board kept outside `app/api/board`;
 * - a route built with `boardReadRoute`, which answers a suspended account
 *   what it answers everyone. That is its rule, and the topic routes' own.
 */

/** The module that asks who is calling the board, as a path from `src`. */
const SEAM = 'lib/board/board-route.ts';
/** The board's page, which answers a suspended account with its own not found. */
const PAGE = 'app/community/(board)/page.tsx';
/** The archive's page, which answers anyone but a moderator with that not found too. */
const ARCHIVE_PAGE = 'app/community/archive/page.tsx';
/** The removed members' page, which answers as the archive's does. */
const REMOVED_MEMBERS_PAGE = 'app/community/removed-members/page.tsx';
/** Where the board's route handlers are, with whatever sits beside them. */
const BOARD_ROUTES = 'app/api/board/';
/** The modules that read the session, by file name: `@/auth`, and what it reads through. */
const SESSION_MODULES = ['auth', 'get-server-session'];

/** The board's question of who is calling, by name. `boardCallerRoute` is another word. */
const CALLER_QUESTION = /\bboardCaller\b/;

/** The sources that name the caller's question, an import or a comment included. */
const askersIn = (sources: AppSource[]): string[] =>
  sources
    .filter(({ source }) => CALLER_QUESTION.test(source))
    .map(({ path }) => path)
    .sort();

/**
 * Each place a source under the board's routes names a module that reads
 * the session, an import of a type included.
 */
const sessionNamingsIn = (sources: AppSource[]): string[] =>
  sources
    .filter(({ path }) => path.startsWith(BOARD_ROUTES))
    .flatMap(({ path, source }) =>
      moduleNamingsOf(source)
        .filter(({ module }) => SESSION_MODULES.includes(module))
        .map(({ module, line }) => `${path}:${line} names ${module}`)
    );

describe('how the scans read a source', () => {
  it('see a source that asks who is calling, in a route or anywhere else', () => {
    const route = [
      "import { boardCaller, boardReadRoute } from '@/lib/board/board-route';",
      "export const GET = boardReadRoute('Board drafts', async () => {",
      '  const caller = await boardCaller();',
    ].join('\n');
    const elsewhere = "import { boardCaller } from '@/lib/board/board-route';";

    expect(
      askersIn([
        { path: 'lib/services/board-digest.ts', source: elsewhere },
        { path: 'app/api/board/drafts/route.ts', source: route },
      ])
    ).toEqual(['app/api/board/drafts/route.ts', 'lib/services/board-digest.ts']);
  });

  it('pass over a route built on the seam: boardCallerRoute is not the question', () => {
    const source = [
      "import { boardCallerRoute, boardJson } from '@/lib/board/board-route';",
      "export const GET = boardCallerRoute('Board viewer', () => async (user) => boardJson(user));",
    ].join('\n');

    expect(askersIn([{ path: 'app/api/board/viewer/route.ts', source }])).toEqual([]);
  });

  it('see the session named under the board’s routes, by an alias, a relative path or backticks', () => {
    const route = [
      "import { auth } from '@/auth';",
      'import { getServerSession } from "../../../../lib/auth/get-server-session";',
      'const later = await import(`@/auth.ts`);',
    ].join('\n');
    const beside = "import type { ServerSession } from '@/lib/auth/get-server-session';";

    expect(
      sessionNamingsIn([
        { path: 'app/api/board/messages/[id]/route.ts', source: route },
        { path: 'app/api/board/messages/who-asks.ts', source: beside },
      ])
    ).toEqual([
      'app/api/board/messages/[id]/route.ts:1 names auth',
      'app/api/board/messages/[id]/route.ts:2 names get-server-session',
      'app/api/board/messages/[id]/route.ts:3 names auth',
      'app/api/board/messages/who-asks.ts:1 names get-server-session',
    ]);
  });

  it('pass over the session named outside the board’s routes, and a path that only has auth in it', () => {
    const names = "import { auth } from '@/auth';";
    const hasAuthInIt = [
      "import { withAuth } from '@/lib/decorators/with-auth';",
      "import { refusalFor } from '@/lib/auth/action-gate';",
    ].join('\n');

    expect(
      sessionNamingsIn([
        { path: 'app/api/releases/route.ts', source: names },
        { path: SEAM, source: names },
        { path: 'app/api/board/held/route.ts', source: hasAuthInIt },
      ])
    ).toEqual([]);
  });
});

describe('who is calling the board', () => {
  const sources = appSources();

  it('is asked by the seam and by the three pages, and by no other source', () => {
    expect(
      askersIn(sources),
      'Build the route with boardCallerRoute, which answers a suspended account itself.'
    ).toEqual([PAGE, ARCHIVE_PAGE, REMOVED_MEMBERS_PAGE, SEAM]);
  });

  it('is not worked out under the board’s routes: no source there names a module that reads the session', () => {
    expect(
      sessionNamingsIn(sources),
      'Build the route with boardCallerRoute, which hands the read the user.'
    ).toEqual([]);
  });

  // A guard, not a pin: were the routes moved, the case above would search nothing and pass.
  it('is searched for where the board’s routes are', () => {
    expect(sources.map(({ path }) => path)).toContain(`${BOARD_ROUTES}viewer/route.ts`);
  });
});
