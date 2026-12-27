/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useBoardArchivedPicksQuery } from '@/hooks/queries/use-board-archived-picks-query';
import { boardPickName } from '@/lib/board/board-pick';
import { boardSearchText } from '@/lib/board/board-search-text';
import type { ArchivedPickRow } from '@/lib/types/domain/board-archive';
import { cn } from '@/lib/utils';

import { DeletedBy, SLIP_CLASS } from './board-archive-slip';
import { boardReadOnScreen } from './board-read';
import { BoardRestoreButton } from './board-restore-button';

interface BoardArchivePicksProps {
  /** What the page is searched for: only the tags and categories named like it stay. */
  search: string;
  className?: string;
  onSettled: () => void;
}

/** Whether a tag or category is named like a search, which may start with `@` or `#`. */
const isNamedLike = ({ pick }: ArchivedPickRow, search: string): boolean =>
  boardPickName(pick).toLowerCase().includes(boardSearchText(search).toLowerCase());

/**
 * The archived tags and categories, the last deleted first, each with the
 * button that puts it back. Nothing is drawn when there are none.
 */
export const BoardArchivePicks = ({ search, className, onSettled }: BoardArchivePicksProps) => {
  const read = useBoardArchivedPicksQuery();
  const shown = (read.data ?? []).filter((row) => isNamedLike(row, search));

  const { inPlace, line } = boardReadOnScreen({
    read,
    loading: { label: 'Loading tags and categories', rows: 1 },
    failed: 'Tags and categories did not load.',
    newOnes: 'changes to tags and categories',
    asksAgain: 'on request',
    className: 'px-0',
    rows: () => (
      <ul aria-label="Archived tags and categories" className="m-0 list-none space-y-3 p-0">
        {shown.map(({ pick, ...stamp }) => (
          <li
            key={boardPickName(pick)}
            className={cn(SLIP_CLASS, 'flex items-center justify-between gap-3 p-3')}
          >
            <div className="min-w-0">
              <p className="m-0 font-bold break-words text-zinc-950">{boardPickName(pick)}</p>
              <DeletedBy {...stamp} />
            </div>
            <BoardRestoreButton
              subject={pick}
              label={`Restore the ${pick.kind} ${boardPickName(pick)}`}
              onSettled={onSettled}
            />
          </li>
        ))}
      </ul>
    ),
  });

  if (read.data !== undefined && shown.length === 0 && line === null) {
    return null;
  }

  return (
    <div className={className}>
      <h2 className="mt-0 mb-3 text-lg font-bold text-zinc-950">Tags and categories</h2>
      {inPlace}
      {line}
    </div>
  );
};
