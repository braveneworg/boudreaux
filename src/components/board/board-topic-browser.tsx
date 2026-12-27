/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { ComponentProps, RefObject } from 'react';

import { useDebounce } from '@/hooks/use-debounce';
import { boardPickName } from '@/lib/board/board-pick';
import { BOARD_SEARCH_MAX } from '@/lib/constants/board';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardDeleteButton } from './board-delete-button';
import { BoardPickBar } from './board-pick-link';
import { BoardTopicList } from './board-topic-list';
import { BoardTopicSortNav } from './board-topic-sort-nav';
import { useBoardLocation } from './use-board-location';

interface BoardTopicBrowserProps
  extends
    ComponentProps<typeof BoardTopicSortNav>,
    Pick<ComponentProps<typeof BoardTopicList>, 'pick' | 'openTopicId'> {
  /** What says how the list is ordered or narrowed: the focus goes here when that changes. */
  orderRef: RefObject<HTMLDivElement | null>;
  /** Who is looking: a moderator can delete the tag or category picked. */
  viewer: BoardViewer | null;
}

/**
 * The topic search, the choice of order, and the list they lead to. A topic
 * tag or a topic category the reader picked takes the place of the order.
 *
 * What is typed lives here and the order does not: the panel keys this by
 * the pick, so another one starts with no search and at the top of its list.
 */
export const BoardTopicBrowser = ({
  pick,
  sort,
  onSortChange,
  openTopicId,
  orderRef,
  viewer,
}: BoardTopicBrowserProps) => {
  const { topicId, view, q, go } = useBoardLocation();
  const [typed, setTyped] = useState('');
  const search = useDebounce(typed.trim(), 300);

  return (
    <>
      <div className="px-4">
        <input
          type="search"
          aria-label="Search topics"
          placeholder="Category, tag, name, or @username"
          value={typed}
          maxLength={BOARD_SEARCH_MAX}
          onChange={(event) => setTyped(event.target.value)}
          className="h-10.5 w-full border-2 border-black bg-zinc-50 px-3 text-[15px] text-zinc-950 placeholder:text-zinc-600"
        />
      </div>
      <div
        ref={orderRef}
        tabIndex={-1}
        role="group"
        aria-label={pick === null ? 'Showing every topic' : `Showing only ${boardPickName(pick)}`}
        className="focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-black"
      >
        {pick === null ? (
          <BoardTopicSortNav sort={sort} onSortChange={onSortChange} />
        ) : (
          <BoardPickBar pick={pick}>
            <BoardDeleteButton
              subject={pick}
              viewer={viewer}
              // Every topic again: none has it any more.
              onDeleted={() => go({ topicId, view, q, pick: null })}
              className="ml-auto"
            >
              Delete
            </BoardDeleteButton>
          </BoardPickBar>
        )}
      </div>
      <BoardTopicList sort={sort} search={search} pick={pick} openTopicId={openTopicId} />
    </>
  );
};
