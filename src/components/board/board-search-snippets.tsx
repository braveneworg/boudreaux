/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardSnippetOf } from '@/lib/board/board-snippet';
import type { BoardMessageSearchView } from '@/lib/types/domain/board';

import { BoardLink } from './use-board-location';

/** How many matches the dialog previews. */
const SNIPPETS_SHOWN = 3;

interface BoardSearchSnippetsProps {
  /** The search the matches answer. */
  term: string;
  found: BoardMessageSearchView;
  /** The topic that is open, kept in the address of the full results. */
  topicId: string | null;
  /** Called when a link has opened its place, so the dialog shuts. */
  onGo: () => void;
}

/**
 * The first matches of a search, as strips of paper: the topic and author
 * of each, then its words around the term. Each opens its topic. A link to
 * the full results follows when there are more matches than are shown.
 */
export const BoardSearchSnippets = ({ term, found, topicId, onGo }: BoardSearchSnippetsProps) => {
  const shown = found.rows.slice(0, SNIPPETS_SHOWN);
  if (shown.length === 0) return null;

  return (
    <div className="min-w-0 border-t-2 border-black">
      <ul aria-label="First matches" className="m-0 list-none divide-y-2 divide-black p-0">
        {shown.map(({ id, topicId: inTopic, topicTitle, author, bodyText }) => {
          const { before, match, after } = boardSnippetOf(bodyText, term);
          return (
            <li key={id} className="min-w-0">
              <BoardLink
                to={{ topicId: inTopic }}
                onGo={onGo}
                className="block px-4 py-2.5 text-zinc-950 no-underline hover:bg-zinc-100 focus-visible:bg-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
              >
                <span className="flex min-w-0 items-baseline gap-x-2 text-[15px] leading-snug">
                  <span className="truncate font-bold">{topicTitle}</span>
                  {author === null ? null : (
                    <span className="shrink-0 text-zinc-700">@{author.username}</span>
                  )}
                </span>
                <span className="mt-0.5 line-clamp-2 text-sm leading-snug wrap-anywhere text-zinc-600">
                  {before}
                  {match === '' ? null : (
                    <mark className="bg-transparent font-bold text-zinc-950">{match}</mark>
                  )}
                  {after}
                </span>
              </BoardLink>
            </li>
          );
        })}
      </ul>
      {found.total > shown.length ? (
        <p className="m-0 border-t-2 border-black px-4 py-3">
          <BoardLink
            to={{ topicId, view: 'search', q: term }}
            onGo={onGo}
            className="text-[15px] font-semibold text-zinc-950 underline decoration-2 underline-offset-4 hover:decoration-(--color-menu-item-pink-400)"
          >
            See all {found.total} matches
          </BoardLink>
        </p>
      ) : null}
    </div>
  );
};
