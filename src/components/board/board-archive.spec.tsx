/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { restoreBoardContentAction } from '@/lib/actions/board-archive-actions';
import type { ArchivedMessageRow, ArchivedPickRow } from '@/lib/types/domain/board-archive';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { BoardArchive } from './board-archive';
import { ANN, MESSAGE_ID, TOPIC_ID } from './board-fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-archive-actions', () => ({ restoreBoardContentAction: vi.fn() }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-20T12:00:00.000Z') }));

const restore = vi.mocked(restoreBoardContentAction);
const fetchMock = vi.fn();

const stamp = { archivedAt: '2026-12-20T10:00:00.000Z', archivedBy: 'mo' };
const topic = { kind: 'topic', id: TOPIC_ID, title: 'Flexi discs', author: ANN, ...stamp } as const;
const message: ArchivedMessageRow = {
  kind: 'message',
  id: MESSAGE_ID,
  topicTitle: 'Lathe cuts',
  bodyText: 'Rain damage is just provenance.',
  isReply: false,
  archivedWithin: null,
  author: ANN,
  ...stamp,
};
const picks: ArchivedPickRow[] = [
  { pick: { kind: 'tag', value: 'flexi' }, ...stamp },
  { pick: { kind: 'category', value: 'TRADES' }, ...stamp, archivedBy: null },
];

const answer = (body: unknown, status = 200) => ({
  ok: status < 300,
  status,
  headers: new Headers(),
  json: async () => body,
});

/** Answer the page's two reads, and draw it. */
const show = (
  rows: unknown[] = [topic, message],
  { listed = picks, status = 200 }: { listed?: ArchivedPickRow[]; status?: number } = {}
) => {
  fetchMock.mockImplementation(async (url: string) =>
    url.startsWith('/api/board/archive/picks')
      ? answer(listed)
      : answer({ rows, nextSkip: null }, status)
  );

  return render(<BoardArchive />, { wrapper: createQueryWrapper() });
};

const CONTENT = { name: 'Archived topics and messages' };
const PICKS = { name: 'Archived tags and categories' };
const slips = async (): Promise<HTMLElement[]> =>
  within(await screen.findByRole('list', CONTENT)).getAllByRole('listitem');

beforeEach(() => {
  fetchMock.mockReset();
  restore.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('BoardArchive, what it lists', () => {
  it('shows a topic with who started it, and who deleted it and when', async () => {
    show();

    const [slip] = await slips();

    expect(slip).toHaveTextContent(/Topic.*Flexi discs.*Started by ann/);
    expect(slip).toHaveTextContent(/Deleted by mo Today at \d/);
  });

  it('shows a message with its topic, its words and who wrote it', async () => {
    show([message, { ...message, id: 'e'.repeat(24), isReply: true }]);

    const [thread, reply] = await slips();

    expect(thread).toHaveTextContent(/Message in Lathe cuts.*Rain damage is just provenance/);
    expect(thread).toHaveTextContent('Written by ann');
    expect(reply).toHaveTextContent('Reply in Lathe cuts');
  });

  it('says so when a message had no words', async () => {
    show([{ ...message, bodyText: '' }]);

    expect((await slips())[0]).toHaveTextContent('No words, only a picture, video or audio.');
  });

  it.each([
    ['topic', 'Its topic is deleted too. It shows again once both are restored.'],
    ['thread', 'The message it replies to is deleted too. It shows again once both are restored.'],
  ] as const)('says when its %s has to be restored as well', async (archivedWithin, said) => {
    show([{ ...message, archivedWithin }]);

    expect((await slips())[0]).toHaveTextContent(said);
  });

  it('shows the start of a long message, and the rest when asked', async () => {
    const long = `${'word '.repeat(100)}the end`;
    show([{ ...message, bodyText: long }]);
    const [slip] = await slips();
    expect(slip).not.toHaveTextContent('the end');

    await userEvent.click(within(slip as HTMLElement).getByRole('button', { name: 'Show all' }));

    expect(slip).toHaveTextContent('the end');
  });

  it('lists the archived tags and categories, whoever deleted them', async () => {
    show();

    const rows = within(await screen.findByRole('list', PICKS)).getAllByRole('listitem');

    expect(rows.map(({ textContent }) => textContent)).toEqual([
      expect.stringMatching(/#flexi.*Deleted by mo Today at \d/),
      expect.stringMatching(/Trades.*Deleted Today at \d/),
    ]);
  });

  it('says what comes here when nothing has', async () => {
    show([], { listed: [] });

    expect(await screen.findByText('No topics or messages in the archive')).toBeInTheDocument();
    expect(screen.queryByRole('list', PICKS)).not.toBeInTheDocument();
  });

  it('says so when it did not load', async () => {
    show([], { status: 500 });

    expect(await screen.findByRole('alert')).toHaveTextContent('The archive did not load.');
  });
});

describe('BoardArchive, its search', () => {
  it('asks for what is typed, and leaves the tags and categories that match', async () => {
    show();
    await slips();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search the archive' }), '@flex');

    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
        '/api/board/archive?skip=0&take=20&search=%40flex'
      )
    );
    const list = await screen.findByRole('list', PICKS);
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(list).toHaveTextContent('#flexi');
  });

  it('says when nothing matches', async () => {
    show([]);

    await userEvent.type(screen.getByRole('searchbox'), 'polka');

    expect(await screen.findByText('No topics or messages match “polka”')).toBeInTheDocument();
  });
});

describe('BoardArchive, restoring', () => {
  it.each([
    ['Restore the topic Flexi discs', { kind: 'topic', id: TOPIC_ID }],
    ['Restore the message by ann in Lathe cuts', { kind: 'message', id: MESSAGE_ID }],
    ['Restore the tag #flexi', { kind: 'tag', value: 'flexi' }],
    ['Restore the category Trades', { kind: 'category', value: 'TRADES' }],
  ] as const)('%s', async (name, subject) => {
    restore.mockResolvedValueOnce({ success: true, data: subject });
    show();

    await userEvent.click(await screen.findByRole('button', { name }));

    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['Restored to the board.']])
    );
    expect(restore.mock.calls).toEqual([[subject]]);
  });

  it('reads the archive again, and keeps the focus on the page once the row is gone', async () => {
    restore.mockResolvedValueOnce({ success: true, data: { kind: 'topic', id: TOPIC_ID } });
    show();
    await slips();
    const row = screen.getByRole('button', { name: 'Restore the topic Flexi discs' });
    fetchMock.mockImplementation(async (url: string) =>
      answer(url.includes('picks') ? picks : { rows: [message], nextSkip: null })
    );

    await userEvent.click(row);

    await waitFor(() => expect(screen.queryByText('Flexi discs')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('region', { name: 'Archive' })).toHaveFocus());
  });

  it('takes a row off that another moderator restored first, and keeps the focus on the page', async () => {
    restore.mockResolvedValueOnce({ success: false, error: 'Nothing changed.', code: 'NOT_FOUND' });
    show();
    await slips();
    const row = screen.getByRole('button', { name: 'Restore the topic Flexi discs' });
    fetchMock.mockImplementation(async (url: string) =>
      answer(url.includes('picks') ? picks : { rows: [message], nextSkip: null })
    );

    await userEvent.click(row);

    await waitFor(() => expect(screen.queryByText('Flexi discs')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('region', { name: 'Archive' })).toHaveFocus());
    expect(vi.mocked(toast.error).mock.calls).toEqual([['Nothing changed.']]);
  });
});
