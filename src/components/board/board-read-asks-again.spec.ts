/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appSources } from '@/test-utils/app-sources';

/**
 * A scan of the board's sources for a line that promises a try nobody is
 * making. A view tells `boardReadOnScreen` whether its read asks again by
 * itself, and the line says "Trying again." on the view's word. Nothing at
 * run time ties that word to the hook that makes the read, so this does: a
 * view may say `'by itself'` only while its hook polls.
 *
 * It is a search of text. It takes a hook to poll when its `refetchInterval`
 * is one of the board's intervals, and knows nothing of a read that only the
 * board's stream asks for again: none is so today.
 */

const MODULE = 'components/board/board-read.tsx';
/** Where the specs' own stand-ins for a view are. */
const SPEC_HARNESSES = 'test-utils/';

/** Each view that hands a read to the module, and the hook that makes that read. */
const HOOK_OF: Record<string, string> = {
  'components/board/board-announcements-view.tsx': 'use-board-announcements-query',
  'components/board/board-archive-list.tsx': 'use-infinite-board-archive-query',
  'components/board/board-archive-picks.tsx': 'use-board-archived-picks-query',
  'components/board/board-attaching-view.tsx': 'use-board-attaching-query',
  'components/board/board-held-queue.tsx': 'use-board-held-query',
  'components/board/board-message-list.tsx': 'use-infinite-board-messages-query',
  'components/board/board-search-results.tsx': 'use-board-message-search-query',
  // Made by the message, which hands it to its thread.
  'components/board/board-thread.tsx': 'use-board-replies-query',
  'components/board/board-topic-list.tsx': 'use-infinite-board-topics-query',
  // Made by the board, which hands it to the pane.
  'components/board/board-topic-pane.tsx': 'use-board-topic-query',
};

const CALLS_THE_MODULE = /\bboardReadOnScreen\(/;
const ASKS_AGAIN = /\basksAgain: '(by itself|on request)'/g;
const POLLS = /\brefetchInterval: BOARD_\w+_MS\b/;

/** What a view tells the module of its read, each time it says it. */
const saidOf = (source: string): string[] =>
  [...source.matchAll(ASKS_AGAIN)].map(({ 1: said = '' }) => said);

describe('how the scan reads a source', () => {
  it('sees what a view says of its read', () => {
    expect(saidOf("  failed: 'Topics did not load.',\n  asksAgain: 'by itself',\n")).toEqual([
      'by itself',
    ]);
    expect(saidOf("asksAgain: 'on request',")).toEqual(['on request']);
  });

  it('takes a hook to poll when its interval is one of the board’s', () => {
    expect(POLLS.test('    refetchInterval: BOARD_REFRESH_MS,')).toBe(true);
    expect(POLLS.test('    refetchInterval: BOARD_AMBIENT_REFRESH_MS,')).toBe(true);
  });

  it('takes a hook with no interval, or one that polls only for a while, not to', () => {
    expect(POLLS.test('    staleTime: SEARCH_STALE_MS,')).toBe(false);
    expect(POLLS.test('    refetchInterval: ({ state }) => (state.data ? 1000 : false),')).toBe(
      false
    );
  });
});

describe('the views that hand a read to boardReadOnScreen', () => {
  const sources = appSources();
  const sourceAt = (path: string): string =>
    sources.find((source) => source.path === path)?.source ?? '';

  it('are the ones the scan knows the hook of', () => {
    const views = sources
      .filter(({ path }) => path !== MODULE && !path.startsWith(SPEC_HARNESSES))
      .filter(({ source }) => CALLS_THE_MODULE.test(source))
      .map(({ path }) => path);

    expect(views.toSorted(), 'Add the view and the hook that makes its read to HOOK_OF.').toEqual(
      Object.keys(HOOK_OF).toSorted()
    );
  });

  it.each(Object.entries(HOOK_OF))(
    '%s says its read asks again by itself only if %s polls',
    (view, hook) => {
      const polls = POLLS.test(sourceAt(`hooks/queries/${hook}.ts`));

      expect(
        saidOf(sourceAt(view)),
        'A line that says "Trying again." needs a read that does: see board-read.tsx.'
      ).toEqual([polls ? 'by itself' : 'on request']);
    }
  );
});
