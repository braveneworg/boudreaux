/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';
import type { ComponentProps } from 'react';

import { useBoardTopicQuery } from '@/hooks/queries/use-board-topic-query';
import { useBoardViewerQuery } from '@/hooks/queries/use-board-viewer-query';
import { useHydrated } from '@/hooks/use-hydrated';
import { boardShownTopicId } from '@/lib/board/board-paths';
import type { BoardLocation } from '@/lib/board/board-paths';
import type { BoardViewerState } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAnnouncementsView } from './board-announcements-view';
import { BoardAttachingView } from './board-attaching-view';
import { BoardComposerBar } from './board-composer-bar';
import { BoardHeldQueue } from './board-held-queue';
import { BoardMainHeader } from './board-main-header';
import { BoardSearchResults } from './board-search-results';
import { BoardEmptyState } from './board-states';
import { BoardTopicPane } from './board-topic-pane';
import { BoardTopicsPanel } from './board-topics-panel';
import { useBoardLocation } from './use-board-location';
import { useBoardMentionNames } from './use-board-mention-names';
import { useBoardStream } from './use-board-stream';

interface BoardProps {
  /**
   * The topic shown when the address names none: the first of the list the
   * server read. `null` on a board with no topics yet.
   */
  defaultTopicId: string | null;
  className?: string;
}

interface BoardMainProps {
  location: BoardLocation;
  /** The topic on screen; `null` under a view, and on a board with no topics. */
  shownTopicId: string | null;
  viewerState: BoardViewerState | undefined;
  topicQuery: ComponentProps<typeof BoardTopicPane>['topicQuery'];
  mentionNames: string[];
  jumpToken: number;
}

/** What the right column shows under its header: a view, the open topic, or that none is open. */
const BoardMain = ({
  location: { topicId, view, q },
  shownTopicId,
  viewerState,
  topicQuery,
  mentionNames,
  jumpToken,
}: BoardMainProps) => {
  const viewer = viewerState?.viewer ?? null;
  if (view === 'announcements') {
    return <BoardAnnouncementsView viewerState={viewerState} topicId={topicId} />;
  }

  if (view === 'held') {
    return <BoardHeldQueue viewerState={viewerState} topicId={topicId} />;
  }

  if (view === 'attaching') {
    return <BoardAttachingView viewerState={viewerState} topicId={topicId} />;
  }

  if (view === 'search') {
    return <BoardSearchResults q={q} viewer={viewer} topicId={topicId} />;
  }

  return shownTopicId === null ? (
    <BoardEmptyState title="No topic is open">Start the first one with Create.</BoardEmptyState>
  ) : (
    <BoardTopicPane
      topicQuery={topicQuery}
      viewer={viewer}
      mentionNames={mentionNames}
      jumpToken={jumpToken}
    />
  );
};

/**
 * The community message board: the topics on the left, the open topic's
 * messages on the right, and the bar where a message is written under
 * both. The address says what is open (`?topic=`, `?view=`), so every
 * place on the board can be linked to and Back works.
 *
 * A screen with room for one column shows the topic list until the address
 * names a topic or a view, then that alone, with a link back to the list.
 */
export const Board = ({ defaultTopicId, className }: BoardProps) => {
  useBoardStream();
  const location = useBoardLocation();
  const { topicId, view, q } = location;
  const { data: viewerState } = useBoardViewerQuery();
  const [jumpToken, setJumpToken] = useState(0);
  // A view takes the topic's place on screen: the topic is then not read.
  const shownTopicId = boardShownTopicId({ topicId, view }, defaultTopicId);
  const topicQuery = useBoardTopicQuery(shownTopicId);
  const topic = topicQuery.data ?? null;
  const mentionNames = useBoardMentionNames(topic);
  const atList = topicId === null && view === null;
  const hydrated = useHydrated();

  return (
    // `data-board` marks the board for the end-to-end tests. `data-hydrated`
    // is "false" in the server markup and "true" once the board answers a
    // click: an E2E click must wait for it or the click is lost.
    // `data-board-composer-bar` says where the bar under the board shows:
    // below `md` the root layout turns the page behind the board the bar's
    // tan, and only where the bar is there to meet it.
    <div
      data-board=""
      data-hydrated={hydrated}
      data-board-composer-bar={atList ? 'from-md' : 'everywhere'}
      className={cn('zine-accent-orchid flex min-h-0 flex-col', className)}
    >
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-7 px-3 pt-5 pb-4 md:grid-cols-[minmax(20rem,29%)_minmax(0,1fr)] md:px-7 md:pt-6 md:pb-5">
        <BoardTopicsPanel
          viewerState={viewerState}
          topicId={topicId}
          openTopicId={shownTopicId}
          view={view}
          className={atList ? 'flex' : 'hidden md:flex'}
        />
        <section
          aria-label="Messages"
          className={cn(
            'bg-menu-item-tan-100 shadow-zine relative min-h-0 min-w-0 flex-col border-2 border-black',
            atList ? 'hidden md:flex' : 'flex'
          )}
        >
          <span
            aria-hidden="true"
            className="bg-menu-item-yellow-200/85 absolute -top-3.25 left-1/2 z-10 h-6 w-28 -translate-x-1/2 rotate-1 border border-black/25 shadow-[1px_1px_0_0_rgba(0,0,0,0.2)]"
          />
          <BoardMainHeader
            topicId={topicId}
            q={view === 'search' ? q : ''}
            className="border-b-2 border-black"
          />
          <BoardMain
            location={location}
            shownTopicId={shownTopicId}
            viewerState={viewerState}
            topicQuery={topicQuery}
            mentionNames={mentionNames}
            jumpToken={jumpToken}
          />
        </section>
      </div>
      <BoardComposerBar
        viewerState={viewerState}
        topic={topic}
        mentionNames={mentionNames}
        onPosted={() => setJumpToken((token) => token + 1)}
        className={cn(atList && 'hidden md:block')}
      />
    </div>
  );
};
