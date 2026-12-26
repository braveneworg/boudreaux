/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { ComponentProps } from 'react';

import { Plus } from 'lucide-react';

import { useDebounce } from '@/hooks/use-debounce';
import { boardHref } from '@/lib/board/board-paths';
import type { BoardView } from '@/lib/board/board-paths';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import { BOARD_SEARCH_MAX } from '@/lib/constants/board';
import type { BoardTopicSort } from '@/lib/constants/board';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { BoardCreateTopicDialog } from './board-create-topic-dialog';
import { BoardPanel } from './board-frame';
import { BoardPanelLinks } from './board-panel-links';
import { BoardPickBar } from './board-pick-link';
import { BoardTopicList } from './board-topic-list';
import { BoardTopicSortNav } from './board-topic-sort-nav';
import { useBoardLocation } from './use-board-location';

interface BoardTopicsPanelProps {
  /** Who is looking and their counts; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic the address names, kept in the links to a view so Back returns to it. */
  topicId: string | null;
  /** The topic shown as open in the list. */
  openTopicId: string | null;
  /** The view open in place of a topic, marked in the panel's own links. */
  view: BoardView | null;
  /** Whether this is the panel shown below `md`, where the board has one column. */
  shownInOneColumn: boolean;
}

interface BoardListOrderProps extends ComponentProps<typeof BoardTopicSortNav> {
  pick: BoardTopicPick | null;
}

/** The choice of the list's order, or the tag or category that brings its own. */
const BoardListOrder = ({ pick, ...order }: BoardListOrderProps) =>
  pick === null ? <BoardTopicSortNav {...order} /> : <BoardPickBar pick={pick} />;

/**
 * The board's left column: the announcements, a moderator's approval queue,
 * then the topics with their Create button, search, order and list. A tag or
 * a category the reader picked takes the place of the order.
 */
export const BoardTopicsPanel = ({
  viewerState,
  topicId,
  openTopicId,
  view,
  shownInOneColumn,
}: BoardTopicsPanelProps) => {
  const { go, pick } = useBoardLocation();
  const [sort, setSort] = useState<BoardTopicSort>('trending');
  const [typed, setTyped] = useState('');
  const [creating, setCreating] = useState(false);
  const search = useDebounce(typed.trim(), 300);
  const viewer = viewerState?.viewer ?? null;

  return (
    <BoardPanel side="topics" shownInOneColumn={shownInOneColumn}>
      <BoardPanelLinks
        topicId={topicId}
        view={view}
        unread={viewerState?.unreadAnnouncements ?? 0}
        held={viewer?.isModerator === true ? (viewerState?.heldMessages ?? 0) : null}
        isAdmin={viewer?.isAdmin === true}
      />
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2.5">
        <h2 className="font-fake-four-cutout bg-menu-item-yellow-200 m-0 px-3 pt-1.25 pb-0.75 text-[2rem] leading-none tracking-[0.03em] text-zinc-950 uppercase">
          Topics
        </h2>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="shadow-zine-sm flex min-h-10 items-center gap-1.5 border-2 border-black bg-black px-3.5 font-bold text-zinc-50 hover:bg-zinc-800 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        >
          <Plus aria-hidden="true" className="size-4" strokeWidth={2.5} />
          Create
        </button>
      </div>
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
      <BoardListOrder pick={pick} sort={sort} onSortChange={setSort} />
      {/* Keyed by what it is narrowed to, so another list starts at its top. */}
      <BoardTopicList
        key={boardHref({ pick })}
        sort={sort}
        search={search}
        pick={pick}
        openTopicId={openTopicId}
      />
      <BoardCreateTopicDialog
        open={creating}
        onOpenChange={setCreating}
        viewer={viewer}
        // Every topic again: the new one may not have what the list is narrowed to.
        onCreated={({ id }) => go({ topicId: id, pick: null })}
      />
    </BoardPanel>
  );
};
