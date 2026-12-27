/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';

import { useDebounce } from '@/hooks/use-debounce';
import { BOARD_SEARCH_MAX } from '@/lib/constants/board';

import { BoardArchiveList } from './board-archive-list';
import { BoardArchivePicks } from './board-archive-picks';

/**
 * What moderators deleted from the board and can restore: a search over
 * everything, the tags and categories, and the topics and messages. The
 * tags and categories come first where one column fits, since the list
 * below goes on as it is scrolled, and stand beside it where two do.
 */
export const BoardArchive = () => {
  const regionRef = useRef<HTMLElement>(null);
  const [typed, setTyped] = useState('');
  const search = useDebounce(typed.trim(), 300);

  // The button that was pressed goes with its row, and would take the focus with it.
  const keepFocus = (): void => regionRef.current?.focus({ preventScroll: true });

  return (
    <section ref={regionRef} tabIndex={-1} aria-label="Archive" className="outline-none">
      <input
        type="search"
        aria-label="Search the archive"
        placeholder="Topic, message, or @username"
        value={typed}
        maxLength={BOARD_SEARCH_MAX}
        onChange={(event) => setTyped(event.target.value)}
        className="h-11 w-full border-2 border-black bg-zinc-50 px-3 text-base text-zinc-950 placeholder:text-zinc-600"
      />
      <div className="mt-6 flex flex-col gap-8 lg:flex-row-reverse lg:items-start">
        <BoardArchivePicks search={search} onRestored={keepFocus} className="lg:w-80 lg:shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="mt-0 mb-3 text-lg font-bold text-zinc-950">Topics and messages</h2>
          <BoardArchiveList search={search} onRestored={keepFocus} />
        </div>
      </div>
    </section>
  );
};
