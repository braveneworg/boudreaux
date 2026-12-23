/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { SyntheticEvent } from 'react';

import { Flag } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ImageHeading } from '@/components/ui/image-heading';
import { BOARD_SEARCH_MAX } from '@/lib/constants/board';
import { cn } from '@/lib/utils';

import { BoardReportDialog } from './board-report-dialog';
import { BoardSearchDialog } from './board-search-dialog';
import { useBoardLocation } from './use-board-location';

interface BoardMainHeaderProps {
  /** The topic the address names, kept in the search's address so Back returns to it. */
  topicId: string | null;
  /** The search that is open; empty when none is. */
  q: string;
  className?: string;
}

/**
 * What heads the board's right column: the live chat heading image, the
 * search over every message on the board, and the abuse report. Where one
 * column fits, the search field gives way to a button that opens the search
 * dialog; both are in the page and the stylesheet shows one, so nothing
 * swaps as the page hydrates.
 */
export const BoardMainHeader = ({ topicId, q, className }: BoardMainHeaderProps) => {
  const { go } = useBoardLocation();
  // Typed text, until the reader types; then theirs. A new search opened
  // elsewhere shows again once the field is cleared of their own.
  const [typed, setTyped] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const term = typed ?? q;

  const search = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const wanted = term.trim();
    if (wanted === '') return;

    setTyped(null);
    go({ topicId, view: 'search', q: wanted });
  };

  return (
    <header className={cn('flex items-center gap-x-3 px-5 py-3 sm:gap-x-4', className)}>
      <ImageHeading
        src="/media/headings/LIVE-CHAT.webp"
        alt="Live chat"
        imageHeight={480}
        priority
        className="m-0 shrink-0"
        imageClassName="h-11 w-auto sm:h-13.5"
      />
      {/* Outside the form: the dialog's own search would submit this one too. */}
      <BoardSearchDialog topicId={topicId} q={q} className="ml-auto md:hidden" />
      <form role="search" onSubmit={search} className="flex min-w-0 gap-2 md:flex-1">
        <input
          type="search"
          aria-label="Search messages"
          placeholder="Search messages or @username"
          value={term}
          maxLength={BOARD_SEARCH_MAX}
          onChange={(event) => setTyped(event.target.value)}
          className="h-10.5 min-w-0 flex-1 border-2 border-black bg-zinc-50 px-3 text-[15px] text-zinc-950 placeholder:text-zinc-600 max-md:hidden"
        />
        <Button
          type="submit"
          variant="ghost"
          className="h-10.5 border-2 border-black bg-black px-4 text-[15px] font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50 max-md:hidden"
        >
          Search
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-10.5 gap-1.5 border-2 border-black bg-zinc-50 px-3 text-[15px] font-semibold text-zinc-950 hover:bg-zinc-200"
          onClick={() => setReporting(true)}
        >
          <Flag aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">Report abuse</span>
        </Button>
      </form>
      <BoardReportDialog open={reporting} onOpenChange={setReporting} />
    </header>
  );
};
