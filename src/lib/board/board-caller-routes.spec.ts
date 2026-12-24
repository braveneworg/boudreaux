// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';
import type { NextResponse } from 'next/server';

import { GET as attachmentFile } from '@/app/api/board/attachments/[id]/file/route';
import { GET as events } from '@/app/api/board/events/route';
import { GET as replies } from '@/app/api/board/messages/[id]/replies/route';
import { GET as messages } from '@/app/api/board/messages/route';
import { GET as search } from '@/app/api/board/messages/search/route';
import { GET as viewer } from '@/app/api/board/viewer/route';
import { auth } from '@/auth';
import { boardAttachmentFileUrl } from '@/lib/services/board-attachment-file';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { appSources } from '@/test-utils/app-sources';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

/**
 * What each of the board's read routes whose answer depends on who asks
 * answers a suspended account, a guest and a member, for a request it can
 * read and for one it cannot. One table for the six, so that a change to
 * where the caller is decided shows as a changed row and not as six diffs.
 * Each route's own spec says what it reads, and that a member is read as
 * themselves; this one says only who is refused, with what, and before or
 * after the session is read.
 *
 * The table is checked against the sources: a board route that names
 * `boardCallerRoute`, in an import or a comment too, and has no row here
 * fails the last case.
 */

vi.mock('server-only', () => ({}));

// The real `withRateLimit` runs; only the limiters behind it are stubbed.
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardReadLimiter: { check: vi.fn() },
  BOARD_READ_LIMIT: 120,
  searchLimiter: { check: vi.fn() },
  SEARCH_LIMIT: 15,
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: {
    board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    http: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn(), state: vi.fn() },
}));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { page: vi.fn(), search: vi.fn(), replies: vi.fn() },
}));
vi.mock('@/lib/services/board-attachment-file', () => ({ boardAttachmentFileUrl: vi.fn() }));

const ID = 'c'.repeat(24);
const USER_ID = 'a'.repeat(24);
const FILE = 'https://private.example/copies/u2/a1/copy.mp4?signed';

const NOT_FOUND = '404 Not found';
const INVALID_QUERY = '400 Invalid query';

/** The session of each caller the table is read for. */
const SESSIONS = {
  'a suspended account': { user: { id: USER_ID, banned: true } },
  'a guest': null,
  'a member': { user: { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' } },
} as const;

type Caller = keyof typeof SESSIONS;

type Route = (request: NextRequest, context: { params: Promise<unknown> }) => Promise<NextResponse>;

const hangUps: AbortController[] = [];

/** Ask a route as a browser would, and hang up when the test ends: one of them answers a stream. */
const ask = (route: Route, path: string, id?: string) => async (): Promise<string> => {
  const hangUp = new AbortController();
  hangUps.push(hangUp);
  const response = await route(
    new NextRequest(`http://localhost:3000/api/board/${path}`, { signal: hangUp.signal }),
    { params: Promise.resolve(id === undefined ? {} : { id }) }
  );
  if (response.status < 400) {
    return `${response.status}`;
  }
  const { error } = (await response.json()) as { error: string };

  return `${response.status} ${error}`;
};

/** Every caller is answered the same. */
const everyone = (answer: string): Record<Caller, string> => ({
  'a suspended account': answer,
  'a guest': answer,
  'a member': answer,
});

/** The board's rule: a suspended account is answered not found, everyone else the read. */
const allButSuspended = (answer: string): Record<Caller, string> => ({
  ...everyone(answer),
  'a suspended account': NOT_FOUND,
});

const TABLE: Array<{
  route: string;
  asked: string;
  get: () => Promise<string>;
  answers: Record<Caller, string>;
}> = [
  {
    route: 'messages',
    asked: 'a topic’s page',
    get: ask(messages, `messages?topic=${ID}`),
    answers: allButSuspended('200'),
  },
  {
    route: 'messages',
    asked: 'no topic',
    get: ask(messages, 'messages'),
    answers: everyone(INVALID_QUERY),
  },
  {
    route: 'messages/search',
    asked: 'a term',
    get: ask(search, 'messages/search?q=flexi'),
    answers: allButSuspended('200'),
  },
  {
    route: 'messages/search',
    asked: 'no term',
    get: ask(search, 'messages/search'),
    answers: everyone(INVALID_QUERY),
  },
  {
    route: 'messages/[id]/replies',
    asked: 'a message’s replies',
    get: ask(replies, `messages/${ID}/replies`, ID),
    answers: allButSuspended('200'),
  },
  {
    route: 'messages/[id]/replies',
    asked: 'an id that is not one',
    get: ask(replies, 'messages/first/replies', 'first'),
    answers: everyone(NOT_FOUND),
  },
  {
    route: 'viewer',
    asked: 'who is looking',
    get: ask(viewer, 'viewer'),
    answers: allButSuspended('200'),
  },
  {
    route: 'events',
    asked: 'the stream',
    get: ask(events, 'events'),
    answers: allButSuspended('200'),
  },
  {
    route: 'attachments/[id]/file',
    asked: 'a part of a file',
    get: ask(attachmentFile, `attachments/${ID}/file?part=copy`, ID),
    answers: allButSuspended('302'),
  },
  {
    route: 'attachments/[id]/file',
    asked: 'a part that is not one',
    get: ask(attachmentFile, `attachments/${ID}/file?part=upload`, ID),
    answers: everyone(INVALID_QUERY),
  },
  {
    route: 'attachments/[id]/file',
    asked: 'an id that is not one',
    get: ask(attachmentFile, 'attachments/nope/file?part=copy', 'nope'),
    answers: everyone(NOT_FOUND),
  },
  {
    route: 'attachments/[id]/file',
    asked: 'an id and a part that are not ones',
    get: ask(attachmentFile, 'attachments/nope/file?part=upload', 'nope'),
    answers: everyone(INVALID_QUERY),
  },
];

/** One case for each row and caller. */
const CASES = TABLE.flatMap(({ route, asked, get, answers }) =>
  Object.entries(answers).map(([caller, answer]) => ({ route, asked, get, caller, answer }))
);

/** Where the board's route handlers are, and what a route handler's file is called. */
const BOARD_ROUTES = 'app/api/board/';
const ROUTE_FILE = '/route.ts';
/** The seam by name, as a whole word. */
const CALLER_ROUTE = /\bboardCallerRoute\b/;

const session = vi.mocked(auth);

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  vi.mocked(BoardViewerService.resolve).mockReset().mockResolvedValue(BOARD_MEMBER_VIEWER);
  vi.mocked(BoardViewerService.state)
    .mockReset()
    .mockResolvedValue({ viewer: null, unreadAnnouncements: 0, heldMessages: 0 });
  vi.mocked(BoardMessageService.page).mockReset().mockResolvedValue({ rows: [], before: null });
  vi.mocked(BoardMessageService.search).mockReset().mockResolvedValue({ total: 0, rows: [] });
  vi.mocked(BoardMessageService.replies).mockReset().mockResolvedValue([]);
  vi.mocked(boardAttachmentFileUrl).mockReset().mockResolvedValue(FILE);
});

afterEach(() => {
  hangUps.splice(0).forEach((hangUp) => hangUp.abort());
});

describe.each(Object.entries(SESSIONS))('%s', (caller, signedIn) => {
  beforeEach(() => {
    session.mockResolvedValue(signedIn as never);
  });

  it.each(CASES.filter((row) => row.caller === caller))(
    'asking $route for $asked is answered $answer',
    async ({ get, answer }) => {
      await expect(get()).resolves.toBe(answer);
    }
  );
});

describe('a request a route refuses before its read', () => {
  it.each(TABLE.filter(({ answers }) => answers['a guest'] === INVALID_QUERY))(
    'asking $route for $asked reads no session',
    async ({ get }) => {
      await get();

      expect(session).not.toHaveBeenCalled();
    }
  );
});

describe('the table', () => {
  it('has a row for every board route that names boardCallerRoute, and for no other', () => {
    const named = appSources()
      .filter(({ path }) => path.startsWith(BOARD_ROUTES) && path.endsWith(ROUTE_FILE))
      .filter(({ source }) => CALLER_ROUTE.test(source))
      .map(({ path }) => path.slice(BOARD_ROUTES.length, -ROUTE_FILE.length))
      .sort();

    expect([...new Set(TABLE.map(({ route }) => route))].sort()).toEqual(named);
  });
});
