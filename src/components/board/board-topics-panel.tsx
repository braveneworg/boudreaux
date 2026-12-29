/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useRef, useState } from 'react';

import { Plus } from 'lucide-react';

import { boardHref } from '@/lib/board/board-paths';
import type { BoardView } from '@/lib/board/board-paths';
import type { BoardTopicSort } from '@/lib/constants/board';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { BoardCreateTopicDialog } from './board-create-topic-dialog';
import { BoardPanel } from './board-frame';
import { BoardModeratorMenu, BoardModeratorMenuButton } from './board-moderator-menu';
import { BoardPanelLinks } from './board-panel-links';
import { BoardTopicBrowser } from './board-topic-browser';
import { useBoardLocation } from './use-board-location';
import { useBoardModeratorMenu } from './use-board-moderator-menu';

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

/** What the panel goes on until it is told who is looking. */
const NOBODY_KNOWN_YET: BoardViewerState = {
  viewer: null,
  unreadAnnouncements: 0,
  heldMessages: 0,
  archivedCategories: [],
};

/**
 * The board's left column: the topics with their Create button and what
 * finds one, under the announcements. A moderator and an admin have the
 * announcements in a menu with their other rows: its button is at the top
 * right, and it opens over the topics, so the rows take no room from them.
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
  const [creating, setCreating] = useState(false);
  const { viewer, unreadAnnouncements, heldMessages, archivedCategories } =
    viewerState ?? NOBODY_KNOWN_YET;
  // Which list this is: every topic's, or that of one tag or category.
  const listAddress = boardHref({ pick });
  const lastListAddress = useRef(listAddress);
  const orderRef = useRef<HTMLDivElement>(null);
  // An admin moderates too (`BoardViewer.isModerator`), so the menu is theirs as well.
  const hasMenu = viewer?.isModerator === true;
  const menu = useBoardModeratorMenu();
  const links = (
    <BoardPanelLinks
      topicId={topicId}
      view={view}
      unread={unreadAnnouncements}
      held={hasMenu ? heldMessages : null}
      isAdmin={viewer?.isAdmin === true}
      onChosen={menu.close}
    />
  );

  // The chip that was pressed goes with the list it was in, or with the topic
  // on a narrow screen, and would take the focus with it. A screen reader is
  // told what the list shows now by the same move.
  useEffect(() => {
    if (lastListAddress.current !== listAddress) {
      lastListAddress.current = listAddress;
      orderRef.current?.focus({ preventScroll: true });
    }
  }, [listAddress]);

  return (
    <BoardPanel side="topics" shownInOneColumn={shownInOneColumn}>
      {!hasMenu && links}
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2.5">
        {/* No larger, or a moderator's menu button would not fit beside it in the narrowest column. */}
        <h2 className="font-fake-four-cutout bg-menu-item-yellow-200 m-0 px-2.5 pt-1.25 pb-0.75 text-[1.5625rem] leading-none tracking-[0.03em] text-zinc-950 uppercase">
          Topics
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="shadow-zine-sm flex min-h-10 items-center gap-1.5 border-2 border-black bg-black px-3 font-bold text-zinc-50 hover:bg-zinc-800 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
          >
            <Plus aria-hidden="true" className="size-4" strokeWidth={2.5} />
            Create
          </button>
          {hasMenu && (
            <BoardModeratorMenuButton
              menu={menu}
              held={heldMessages}
              unread={unreadAnnouncements}
            />
          )}
        </div>
      </div>
      {/* What the menu lies over, and is no taller than. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {hasMenu && <BoardModeratorMenu menu={menu}>{links}</BoardModeratorMenu>}
        <BoardTopicBrowser
          key={listAddress}
          pick={pick}
          sort={sort}
          onSortChange={setSort}
          openTopicId={openTopicId}
          orderRef={orderRef}
          viewer={viewer}
        />
      </div>
      <BoardCreateTopicDialog
        open={creating}
        onOpenChange={setCreating}
        viewer={viewer}
        archivedCategories={archivedCategories}
        // Every topic again: the new one may not have what the list is narrowed to.
        onCreated={({ id }) => go({ topicId: id, pick: null })}
      />
    </BoardPanel>
  );
};
