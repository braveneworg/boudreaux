// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { GET as attachmentFile } from '@/app/api/board/attachments/[id]/file/route';
import { GET as events } from '@/app/api/board/events/route';
import { GET as replies } from '@/app/api/board/messages/[id]/replies/route';
import { GET as messages } from '@/app/api/board/messages/route';
import { GET as search } from '@/app/api/board/messages/search/route';
import { GET as pictureFile } from '@/app/api/board/pictures/[id]/file/route';
import { GET as picture } from '@/app/api/board/pictures/[id]/route';
import { GET as topic } from '@/app/api/board/topics/[id]/route';
import { GET as viewer } from '@/app/api/board/viewer/route';
import { auth } from '@/auth';
import { boardAttachmentFileUrl } from '@/lib/services/board-attachment-file';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { boardPictureFileUrl } from '@/lib/services/board-picture-file';
import { BoardPictureService } from '@/lib/services/board-picture-service';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { appSources } from '@/test-utils/app-sources';
import {
  allButSuspended,
  ask,
  everyone,
  hangUpAll,
  ID,
  INVALID_QUERY,
  NOT_FOUND,
  SESSIONS,
} from '@/test-utils/board-caller-answers';
import type { CallerRow } from '@/test-utils/board-caller-answers';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

/**
 * What each of the board's read routes whose answer depends on who asks
 * answers a suspended account, a guest and a member, for a request it can
 * read and for one it cannot. One table for them all, so that a change to
 * where the caller is decided shows as a changed row and not as six diffs.
 * Each route's own spec says what it reads, and that a member is read as
 * themselves; this one says only who is refused, with what, and before or
 * after the session is read.
 *
 * A board route that names `boardCallerRoute`, in an import or a comment
 * too, and has no row here fails the last case.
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
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: { open: vi.fn() } }));
vi.mock('@/lib/services/board-picture-service', () => ({
  BoardPictureService: { uploadState: vi.fn() },
}));
vi.mock('@/lib/services/board-picture-file', () => ({ boardPictureFileUrl: vi.fn() }));
vi.mock('@/lib/services/board-attachment-file', () => ({ boardAttachmentFileUrl: vi.fn() }));

const FILE = 'https://private.example/copies/u2/a1/copy.mp4?signed';

/** One request to a route, what it asked for, and how each caller is answered. */
const row = (
  route: string,
  asked: string,
  get: CallerRow['get'],
  answers: CallerRow['answers']
): CallerRow => ({ route, asked, get, answers });

const TABLE: CallerRow[] = [
  row('messages', 'a topic’s page', ask(messages, `messages?topic=${ID}`), allButSuspended('200')),
  row('messages', 'no topic', ask(messages, 'messages'), everyone(INVALID_QUERY)),
  row('messages/search', 'a term', ask(search, 'messages/search?q=flexi'), allButSuspended('200')),
  row('messages/search', 'no term', ask(search, 'messages/search'), everyone(INVALID_QUERY)),
  row(
    'messages/[id]/replies',
    'a message’s replies',
    ask(replies, `messages/${ID}/replies`, ID),
    allButSuspended('200')
  ),
  row(
    'messages/[id]/replies',
    'an id that is not one',
    ask(replies, 'messages/first/replies', 'first'),
    everyone(NOT_FOUND)
  ),
  row('topics/[id]', 'a topic’s header', ask(topic, `topics/${ID}`, ID), allButSuspended('200')),
  row(
    'topics/[id]',
    'an id that is not one',
    ask(topic, 'topics/flexi', 'flexi'),
    everyone(NOT_FOUND)
  ),
  row('viewer', 'who is looking', ask(viewer, 'viewer'), allButSuspended('200')),
  row('events', 'the stream', ask(events, 'events'), allButSuspended('200')),
  row(
    'attachments/[id]/file',
    'a part of a file',
    ask(attachmentFile, `attachments/${ID}/file?part=copy`, ID),
    allButSuspended('302')
  ),
  row(
    'attachments/[id]/file',
    'a part that is not one',
    ask(attachmentFile, `attachments/${ID}/file?part=upload`, ID),
    everyone(INVALID_QUERY)
  ),
  row(
    'attachments/[id]/file',
    'an id that is not one',
    ask(attachmentFile, 'attachments/nope/file?part=copy', 'nope'),
    everyone(NOT_FOUND)
  ),
  row(
    'attachments/[id]/file',
    'an id and a part that are not ones',
    ask(attachmentFile, 'attachments/nope/file?part=upload', 'nope'),
    everyone(INVALID_QUERY)
  ),
  row(
    'pictures/[id]/file',
    'a part of a picture',
    ask(pictureFile, `pictures/${ID}/file?part=card`, ID),
    allButSuspended('302')
  ),
  row(
    'pictures/[id]/file',
    'a part a picture does not have',
    ask(pictureFile, `pictures/${ID}/file?part=poster`, ID),
    everyone(INVALID_QUERY)
  ),
  row(
    'pictures/[id]/file',
    'an id that is not one',
    ask(pictureFile, 'pictures/nope/file?part=copy', 'nope'),
    everyone(NOT_FOUND)
  ),
  row('pictures/[id]', 'where a picture stands', ask(picture, `pictures/${ID}`, ID), {
    ...everyone(NOT_FOUND),
    'a member': '200',
  }),
  row(
    'pictures/[id]',
    'an id that is not one',
    ask(picture, 'pictures/nope', 'nope'),
    everyone(NOT_FOUND)
  ),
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
  vi.mocked(BoardViewerService.state).mockReset().mockResolvedValue({
    viewer: null,
    unreadAnnouncements: 0,
    heldMessages: 0,
    archivedCategories: [],
  });
  vi.mocked(BoardMessageService.page).mockReset().mockResolvedValue({ rows: [], before: null });
  vi.mocked(BoardMessageService.search).mockReset().mockResolvedValue({ total: 0, rows: [] });
  vi.mocked(BoardMessageService.replies).mockReset().mockResolvedValue([]);
  vi.mocked(BoardTopicService.open)
    .mockReset()
    .mockResolvedValue({ id: ID } as never);
  vi.mocked(boardAttachmentFileUrl).mockReset().mockResolvedValue(FILE);
  vi.mocked(boardPictureFileUrl).mockReset().mockResolvedValue(FILE);
  vi.mocked(BoardPictureService.uploadState)
    .mockReset()
    .mockResolvedValue({ id: ID, state: 'ready', error: null });
});

afterEach(() => {
  hangUpAll();
});

describe.each(Object.entries(SESSIONS))('%s', (caller, signedIn) => {
  beforeEach(() => {
    session.mockResolvedValue(signedIn as never);
  });

  it.each(CASES.filter((one) => one.caller === caller))(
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
