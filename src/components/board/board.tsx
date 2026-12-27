/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ComponentProps } from 'react';

import { useBoardTopicQuery } from '@/hooks/queries/use-board-topic-query';
import { useBoardViewerQuery } from '@/hooks/queries/use-board-viewer-query';
import { useHydrated } from '@/hooks/use-hydrated';
import { boardShownTopicId, isBoardAtList } from '@/lib/board/board-paths';
import type { BoardLocation } from '@/lib/board/board-paths';
import type { BoardViewerState } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAnnouncementsView } from './board-announcements-view';
import { BoardAttachingView } from './board-attaching-view';
import { BoardComposerProvider } from './board-composer';
import { BoardComposerBar } from './board-composer-bar';
import { BoardFrame, BoardPanel } from './board-frame';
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
   * server read. `null` when that list is empty.
   */
  defaultTopicId: string | null;
}

interface BoardMainProps {
  location: BoardLocation;
  /** The topic on screen; `null` under a view, and when the address names none and the list it opens on is empty. */
  shownTopicId: string | null;
  viewerState: BoardViewerState | undefined;
  topicQuery: ComponentProps<typeof BoardTopicPane>['topicQuery'];
  mentionNames: string[];
}

/** What the right column shows under its header: a view, the open topic, or that none is open. */
const BoardMain = ({
  location: { topicId, view, q },
  shownTopicId,
  viewerState,
  topicQuery,
  mentionNames,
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
    <BoardEmptyState title="No topic is open">
      Open one from the list, or start one with Create.
    </BoardEmptyState>
  ) : (
    <BoardTopicPane topicQuery={topicQuery} viewer={viewer} mentionNames={mentionNames} />
  );
};

/**
 * The community message board: the topics on the left, the open topic's
 * messages on the right, and the bar where a message is written under
 * both. The address says what is open (`?topic=`, `?view=`, `?tag=`,
 * `?category=`), so every
 * place on the board can be linked to and Back works.
 *
 * A screen with room for one column shows the topic list until the address
 * names a topic or a view, then that alone, with a link back to the list. A
 * tag or a category pressed in the topic leads there too (`listFirst`).
 *
 * It mounts the composer once, over the topic and the bar alike: what a
 * member has written, and a file of theirs on its way, outlive whichever of
 * them is on screen.
 *
 * Where it sits on the page, and how tall it is, is its frame's to say
 * (`board-frame.tsx`).
 */
export const Board = ({ defaultTopicId }: BoardProps) => {
  useBoardStream();
  const location = useBoardLocation();
  const { topicId, view, q } = location;
  const { data: viewerState } = useBoardViewerQuery();
  // A view takes the topic's place on screen: the topic is then not read.
  const shownTopicId = boardShownTopicId({ topicId, view }, defaultTopicId);
  const topicQuery = useBoardTopicQuery(shownTopicId);
  const topic = topicQuery.data ?? null;
  const mentionNames = useBoardMentionNames(topic);
  const atList = isBoardAtList(location);
  const hydrated = useHydrated();

  return (
    <BoardComposerProvider viewerState={viewerState}>
      {/* `data-board` marks the board for the end-to-end tests. `data-hydrated`
          is "false" in the server markup and "true" once the board answers a
          click: an E2E click must wait for it or the click is lost. */}
      <BoardFrame
        data-board=""
        data-hydrated={hydrated}
        foot={
          <BoardComposerBar
            viewerState={viewerState}
            topic={topic}
            mentionNames={mentionNames}
            className={cn(atList && 'hidden md:block')}
          />
        }
      >
        <BoardTopicsPanel
          viewerState={viewerState}
          topicId={topicId}
          openTopicId={shownTopicId}
          view={view}
          shownInOneColumn={atList}
        />
        <BoardPanel side="messages" shownInOneColumn={!atList}>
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
          />
        </BoardPanel>
      </BoardFrame>
    </BoardComposerProvider>
  );
};
