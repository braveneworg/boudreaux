/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { SyntheticEvent } from 'react';

import { Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { BOARD_SEARCH_MAX } from '@/lib/constants/board';
import { cn } from '@/lib/utils';

import { BoardSearchSnippets } from './board-search-snippets';
import { useBoardSearchAsTyped } from './use-board-search-as-typed';

import type { BoardTypedSearch } from './use-board-search-as-typed';

interface BoardSearchDialogProps {
  /** The topic the address names, kept in the address of the full results. */
  topicId: string | null;
  /** The search whose results are on screen, which the dialog opens with; empty when none is. */
  q: string;
  /** For the button that opens the dialog. */
  className?: string;
}

const HINT = 'Search by topic, category, username, tag or text.';

/** What the line under the field says of the search. */
const statusLineOf = (search: BoardTypedSearch): string => {
  switch (search.stage) {
    case 'idle':
      return HINT;
    case 'searching':
      return 'Searching…';
    case 'refused':
      return 'Too many searches. Wait a moment and try again.';
    case 'failed':
      return 'The search did not run. Try again.';
    case 'found': {
      const { total } = search.found;
      if (total === 0) return 'No matches found';
      return total === 1 ? '1 match found' : `${total} matches found`;
    }
  }
};

// White paper, pinned near the top of the screen so the keyboard does not
// cover what is found, with the page's pink behind it as a hard shadow.
const SHEET_CLASSES =
  'top-4 max-h-[calc(100dvh-2rem)] translate-y-0 gap-0 overflow-y-auto bg-white p-0 shadow-[6px_6px_0_0_var(--color-menu-item-pink-400)]';

interface SearchSheetProps extends Pick<BoardSearchDialogProps, 'topicId' | 'q'> {
  onGo: () => void;
}

/** What the open dialog holds. Mounted with each opening, so it starts from `q` every time. */
const SearchSheet = ({ topicId, q, onGo }: SearchSheetProps) => {
  const [typed, setTyped] = useState(q);
  const { search, searchNow } = useBoardSearchAsTyped(typed, q.trim());

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    searchNow();
  };

  return (
    <>
      <div className="min-w-0 px-4 pt-4 pb-3">
        <DialogTitle className="font-fake-four-cutout m-0 w-fit origin-left -rotate-2 text-5xl leading-none text-zinc-950">
          Search
        </DialogTitle>
        <DialogDescription className="sr-only">
          Search every message on the board.
        </DialogDescription>
        <form role="search" onSubmit={submit} className="mt-3 flex min-w-0 gap-2">
          <input
            type="search"
            aria-label="Search messages"
            value={typed}
            maxLength={BOARD_SEARCH_MAX}
            enterKeyHint="search"
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-none border-2 border-black bg-white px-3 text-base text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
          <Button
            type="submit"
            variant="ghost"
            className="h-11 gap-1.5 rounded-none border-2 border-black bg-black px-3 text-[15px] font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
          >
            <Search aria-hidden="true" className="size-4" />
            Search
          </Button>
        </form>
        <p
          role="status"
          className={cn(
            'm-0 mt-2.5 text-[15px] leading-snug',
            search.stage === 'found' ? 'font-bold text-zinc-950' : 'text-zinc-700'
          )}
        >
          {statusLineOf(search)}
        </p>
      </div>
      {search.stage === 'found' ? (
        <BoardSearchSnippets
          term={search.term}
          found={search.found}
          topicId={topicId}
          onGo={onGo}
        />
      ) : null}
    </>
  );
};

/**
 * The board's message search where one column fits: a button that opens a
 * sheet of paper with the search field. It searches as the reader types
 * and shows the first matches, each a link to its topic, and a link to the
 * full results.
 */
export const BoardSearchDialog = ({ topicId, q, className }: BoardSearchDialogProps) => {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label="Search messages"
          className={cn(
            'h-10.5 border-2 border-black bg-black px-3 text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50',
            className
          )}
        >
          <Search aria-hidden="true" className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className={SHEET_CLASSES}>
        <SearchSheet topicId={topicId} q={q} onGo={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
};
