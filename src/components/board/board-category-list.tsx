/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useCallback, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Check } from 'lucide-react';
import { flushSync } from 'react-dom';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { BOARD_CATEGORY_PAGE_SIZE } from '@/lib/constants/board';
import { BOARD_CATEGORIES, boardCategoryLabel } from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';
import { cn } from '@/lib/utils';

import { boardCategoryOffer, boardCategoryPlace } from './board-category-offer';

/** The whole pages it takes to list the category in a place; one, for a place there is none of. */
const pagesUpTo = (place: number): number =>
  Math.max(1, Math.ceil(place / BOARD_CATEGORY_PAGE_SIZE)) * BOARD_CATEGORY_PAGE_SIZE;

interface BoardCategoryListProps {
  /** The categories a moderator archived, which are not offered. */
  archivedCategories: readonly BoardCategory[];
  /** The category the topic has now, which the list marks. */
  chosen: BoardCategory;
  /** Called with the category that was pressed, or found and entered. */
  onChoose: (category: BoardCategory) => void;
}

/**
 * The categories a new topic may have, to search and to scroll: General,
 * then the others under their headings. It lists a page of them, and a page
 * more each time its end is scrolled into view. What is typed narrows it to
 * the categories the term finds, from its first page again. It opens on the
 * category the topic has: the pages up to it are listed, and the keys start
 * on it. It holds its term and its place itself, so one opened anew starts
 * over.
 */
export const BoardCategoryList = ({
  archivedCategories,
  chosen,
  onChoose,
}: BoardCategoryListProps) => {
  const [term, setTerm] = useState('');
  const [limit, setLimit] = useState(() =>
    pagesUpTo(boardCategoryPlace({ archivedCategories, category: chosen }))
  );
  const endRef = useRef<HTMLDivElement>(null);
  const { groups, hasMore } = boardCategoryOffer({ archivedCategories, term, limit });

  const listAPageMore = useCallback(
    () => setLimit((listed) => listed + BOARD_CATEGORY_PAGE_SIZE),
    []
  );

  useInfiniteScroll(endRef, {
    hasNextPage: hasMore,
    // Nothing is fetched: the browser has every category, and lists more of them.
    isFetchingNextPage: false,
    fetchNextPage: listAPageMore,
  });

  /** cmdk goes to the last category that is listed, so the keys for the end list them all first. */
  const listAllForTheEnd = ({ key, metaKey }: KeyboardEvent): void => {
    if (key === 'End' || (key === 'ArrowDown' && metaKey)) {
      flushSync(() => setLimit(BOARD_CATEGORIES.length));
    }
  };

  const search = (typed: string): void => {
    setTerm(typed);
    setLimit(BOARD_CATEGORY_PAGE_SIZE);
  };

  return (
    // The offer is narrowed here, by the board's own reading of a term, so cmdk's is off.
    <Command
      label="Search categories"
      shouldFilter={false}
      defaultValue={boardCategoryLabel(chosen)}
      onKeyDown={listAllForTheEnd}
    >
      <CommandInput value={term} onValueChange={search} placeholder="Search categories" />
      <CommandList>
        <CommandEmpty>No category matches “{term.trim()}”.</CommandEmpty>
        {groups.map(({ heading, options }) => (
          <CommandGroup key={heading ?? ''} heading={heading ?? undefined}>
            {options.map(({ value, label }) => (
              <CommandItem
                key={value}
                value={label}
                aria-checked={value === chosen}
                onSelect={() => onChoose(value)}
              >
                {label}
                <Check
                  aria-hidden="true"
                  className={cn('ml-auto', value === chosen ? 'opacity-100' : 'opacity-0')}
                />
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {/* As tall as two categories and laid over the last of them, so the
            end is in view as soon as the keys or a finger reach the last one. */}
        <div ref={endRef} aria-hidden="true" className="pointer-events-none -mt-16 h-16" />
      </CommandList>
    </Command>
  );
};
