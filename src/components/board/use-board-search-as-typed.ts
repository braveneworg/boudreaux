/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useState } from 'react';

import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import { useDebounce } from '@/hooks/use-debounce';
import type { BoardMessageSearchView } from '@/lib/types/domain/board';
import { HttpError } from '@/utils/fetch-and-parse';

/** How long the reader must stop typing before a search is asked. */
const PAUSE_MS = 400;
/** The shortest term a pause searches for; the button and Enter search for less. */
const TYPED_MIN = 2;
const TOO_MANY_REQUESTS = 429;

/** Where a search typed into the dialog has got to. */
export type BoardTypedSearch =
  | { stage: 'idle' }
  | { stage: 'searching' }
  | { stage: 'refused' }
  | { stage: 'failed' }
  | { stage: 'found'; term: string; found: BoardMessageSearchView };

export interface BoardSearchAsTyped {
  search: BoardTypedSearch;
  /** Search for what is typed now, without waiting for a pause. */
  searchNow: () => void;
}

/** A search that has not been asked yet: it waits for a pause, or for more to search for. */
const waitingOn = (term: string): BoardTypedSearch => ({
  stage: term.length >= TYPED_MIN ? 'searching' : 'idle',
});

/** Whether the reader has typed on from the term they asked for at once. */
const isLeftBehind = (wanted: string | null, term: string): boolean =>
  wanted !== null && wanted !== term;

const failureOf = (error: unknown): BoardTypedSearch => ({
  stage: error instanceof HttpError && error.status === TOO_MANY_REQUESTS ? 'refused' : 'failed',
});

const foundOf = (term: string, found: BoardMessageSearchView | undefined): BoardTypedSearch =>
  found === undefined ? { stage: 'searching' } : { stage: 'found', term, found };

/**
 * Searches the board's messages for what the reader types: after a pause,
 * from two characters, and at once when asked. What is found belongs to
 * the term on screen: while the reader types on, the search is `searching`
 * and the last answer is not given.
 *
 * A refused search is not asked again by itself: each try counts against
 * the search limit.
 *
 * @param typed - The field's text.
 * @param asked - A term to search for from the start, without a pause.
 * @returns Where the search has got to, and the way to search at once.
 */
export const useBoardSearchAsTyped = (typed: string, asked = ''): BoardSearchAsTyped => {
  const term = typed.trim();
  // The term asked for at once. It stands only while it is what is typed:
  // typing on drops it, so coming back to it waits for a pause like any other.
  const [wanted, setWanted] = useState<string | null>(asked);
  if (isLeftBehind(wanted, term)) setWanted(null);
  const paused = useDebounce(term, PAUSE_MS);
  const isAsked = wanted === term || (paused === term && term.length >= TYPED_MIN);
  const isSettled = term !== '' && isAsked;
  const { data, isPending, isError, error } = useBoardMessageSearchQuery(isSettled ? term : '', {
    retry: false,
  });

  const answer = isError ? failureOf(error) : foundOf(term, isPending ? undefined : data);

  return { search: isSettled ? answer : waitingOn(term), searchNow: () => setWanted(term) };
};
