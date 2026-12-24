/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appSources } from '@/test-utils/app-sources';
import type { AppSource } from '@/test-utils/app-sources';
import { lineOf } from '@/test-utils/repository-sources';

/**
 * A scan of the app's sources for what `boardCallerRoute` exists to stop
 * being forgotten: a board route that asks who is calling by hand, and so
 * has to remember to answer a suspended account not found.
 *
 * The type does most of it: a handler given to `boardCallerRoute` holds a
 * user or a guest, never a caller that might be suspended. What the type
 * cannot reach is a route that goes round the seam, and that is what this
 * searches for. It is a search of text, and says below what it searches
 * for. A name put together at run time is not found. A comment that quotes
 * one of the names is found: reword it.
 */

/** The module that asks who is calling a board route, as a path from `src`. */
const SEAM = 'lib/board/board-route.ts';
/** The board's page, which answers a suspended account with the page's own not found. */
const PAGE = 'app/community/(board)/page.tsx';
/** Where the board's route handlers are, and what a route handler's file is called. */
const BOARD_ROUTES = 'app/api/board/';
const ROUTE_FILE = /\/route\.tsx?$/;
/** The modules that read the session, by file name: `@/auth` and what it reads through. */
const SESSION_MODULES = ['auth', 'get-server-session'];

/** The board's question of who is calling, by name. `boardCallerRoute` is another word. */
const CALLER_QUESTION = /\bboardCaller\b/g;
/** A quoted path, in any of the three quotes: what an import of any kind names. */
const QUOTED_PATH = /(['"`])([^'"`\s]*\/[^'"`\s]*)\1/g;

const isBoardRoute = (path: string): boolean =>
  path.startsWith(BOARD_ROUTES) && ROUTE_FILE.test(path);

/** The module a path names: its last part, without an extension. */
const moduleNamed = (path: string): string =>
  (path.split('/').at(-1) ?? '').replace(/\.[jt]sx?$/, '');

/** The lines a source asks the caller's question on. */
const questionLinesOf = (source: string): number[] =>
  [...source.matchAll(CALLER_QUESTION)].map(({ index }) => lineOf(source, index));

/** The lines a source names a module that reads the session on, whatever comes before the file name. */
const sessionLinesOf = (source: string): number[] =>
  [...source.matchAll(QUOTED_PATH)]
    .filter(({ 2: path = '' }) => SESSION_MODULES.includes(moduleNamed(path)))
    .map(({ index }) => lineOf(source, index));

/**
 * Each place a source asks who is calling the board by hand: the caller's
 * question named anywhere but in the seam and the page, and the session
 * read by a board route itself.
 */
const handReadsIn = (sources: AppSource[]): string[] =>
  sources.flatMap(({ path, source }) => [
    ...(path === SEAM || path === PAGE
      ? []
      : questionLinesOf(source).map((line) => `${path}:${line} asks boardCaller`)),
    ...(isBoardRoute(path)
      ? sessionLinesOf(source).map((line) => `${path}:${line} reads the session`)
      : []),
  ]);

describe('how the scan reads a source', () => {
  it('sees a board route that asks who is calling by hand', () => {
    const source = [
      "import { boardCaller, boardReadRoute } from '@/lib/board/board-route';",
      "export const GET = boardReadRoute('Board drafts', async () => {",
      '  const caller = await boardCaller();',
    ].join('\n');

    expect(handReadsIn([{ path: 'app/api/board/drafts/route.ts', source }])).toEqual([
      'app/api/board/drafts/route.ts:1 asks boardCaller',
      'app/api/board/drafts/route.ts:3 asks boardCaller',
    ]);
  });

  it('sees the question asked outside the board’s routes too', () => {
    const source = "import { boardCaller } from '@/lib/board/board-route';";

    expect(handReadsIn([{ path: 'lib/services/board-digest.ts', source }])).toEqual([
      'lib/services/board-digest.ts:1 asks boardCaller',
    ]);
  });

  it('sees a board route that reads the session itself, by an alias, a relative path or backticks', () => {
    const source = [
      "import { auth } from '@/auth';",
      'import { getServerSession } from "../../../../lib/auth/get-server-session";',
      'const later = await import(`@/auth.ts`);',
    ].join('\n');

    expect(handReadsIn([{ path: 'app/api/board/messages/[id]/route.ts', source }])).toEqual([
      'app/api/board/messages/[id]/route.ts:1 reads the session',
      'app/api/board/messages/[id]/route.ts:2 reads the session',
      'app/api/board/messages/[id]/route.ts:3 reads the session',
    ]);
  });

  it('passes over a route built on the seam, the seam itself and the page', () => {
    const route = [
      "import { boardCallerRoute, boardJson } from '@/lib/board/board-route';",
      "export const GET = boardCallerRoute('Board viewer', () => async (user) => boardJson(user));",
    ].join('\n');
    const asks = 'const caller = await boardCaller();';

    expect(
      handReadsIn([
        { path: 'app/api/board/viewer/route.ts', source: route },
        { path: SEAM, source: `import { auth } from '@/auth';\n${asks}` },
        { path: PAGE, source: asks },
      ])
    ).toEqual([]);
  });

  it('passes over the session read outside the board’s routes, and a module that only shares a name', () => {
    const reads = "import { auth } from '@/auth';";
    const shares = "import { withAuth } from '@/lib/decorators/with-auth';";

    expect(
      handReadsIn([
        { path: 'app/api/releases/route.ts', source: reads },
        { path: 'app/api/board/held/route.ts', source: shares },
      ])
    ).toEqual([]);
  });
});

describe('who is calling the board', () => {
  const sources = appSources();

  it('is asked by the seam and the page, which the scan can see', () => {
    expect(
      sources.filter(({ source }) => questionLinesOf(source).length > 0).map(({ path }) => path)
    ).toEqual(expect.arrayContaining([SEAM, PAGE]));
  });

  it('is read by the board’s routes, which the scan can see', () => {
    expect(sources.filter(({ path }) => isBoardRoute(path)).map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        'app/api/board/viewer/route.ts',
        'app/api/board/attachments/[id]/file/route.ts',
      ])
    );
  });

  it('is asked by hand nowhere else: no other source names boardCaller, and no board route reads the session', () => {
    expect(
      handReadsIn(sources),
      'Build the route with boardCallerRoute, which answers a suspended account itself.'
    ).toEqual([]);
  });
});
