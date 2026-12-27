/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ArrowLeft } from 'lucide-react';

import { isBriefBoardDescription } from '@/lib/board/board-description';
import type { BoardTopicView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardDeleteButton } from './board-delete-button';
import { BoardMessageList } from './board-message-list';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { BoardTopicDescription } from './board-topic-description';
import { BoardTopicHeader } from './board-topic-header';
import { BOARD_BACK_LINK_CLASS } from './board-view-frame';
import { BoardLink, useBoardLocation } from './use-board-location';

import type { BoardReadResult } from './board-read';

interface BoardTopicPaneProps {
  /** The read of the open topic: `null` data is a topic that no longer exists. */
  topicQuery: BoardReadResult<BoardTopicView | null>;
  viewer: BoardViewer | null;
  /** The usernames a reply field's mention button offers. */
  mentionNames: string[];
}

/** Shown where one column fits: the way from a topic back to the list of them. */
const BackToTopics = () => (
  <BoardLink to={{}} className={cn(BOARD_BACK_LINK_CLASS, 'shrink-0')}>
    <ArrowLeft aria-hidden="true" className="size-4" />
    Back to topics
  </BoardLink>
);

/**
 * The header stays put over the messages only in a window with room for
 * both: two columns wide and tall enough. Anywhere smaller it scrolls away
 * with them, or a short window would be all header.
 */
const STAYS_WHEN_ROOMY =
  'md:[@media(min-height:44rem)]:sticky md:[@media(min-height:44rem)]:top-0 md:[@media(min-height:44rem)]:z-10';

/**
 * Where one column fits, the bar that stays over the messages: the way
 * back, and the topic's name for when its header has scrolled away. The
 * name is for the eye: the header's heading already says it.
 */
const TopicBar = ({ title }: Pick<BoardTopicView, 'title'>) => (
  <div
    data-board-heads=""
    className="sticky top-0 z-10 flex items-center gap-3 border-b border-black bg-zinc-50 px-5 py-2 md:hidden"
  >
    <BackToTopics />
    <span aria-hidden="true" className="min-w-0 flex-1 truncate text-right text-sm text-zinc-800">
      {title}
    </span>
  </div>
);

/**
 * What heads an open topic's messages. A few paragraphs of words are part
 * of the header, and stay over the messages with it; a longer description,
 * one with pictures, video or audio, or one that waits, goes under it and
 * scrolls away with them.
 */
const TopicHeads = ({ topic, viewer }: { topic: BoardTopicView; viewer: BoardViewer | null }) => {
  const { go } = useBoardLocation();
  const about = <BoardTopicDescription topic={topic} viewer={viewer} />;
  const isBrief = isBriefBoardDescription(topic);

  return (
    <>
      <TopicBar title={topic.title} />
      <BoardTopicHeader
        topic={topic}
        about={isBrief ? about : undefined}
        action={
          <BoardDeleteButton
            subject={{ kind: 'topic', id: topic.id }}
            viewer={viewer}
            // To the list: there is no topic here any more.
            onDeleted={() => go({})}
            className="ml-auto shrink-0"
          >
            Delete
          </BoardDeleteButton>
        }
        className={STAYS_WHEN_ROOMY}
      />
      {/* Always there, so the list hears of a description that comes once it is approved. */}
      <div data-board-scroll-watch="">
        {!isBrief && <div className="border-b border-black bg-zinc-50 px-5 py-3.5">{about}</div>}
      </div>
    </>
  );
};

/**
 * An open topic: its header, what it is for and its messages, in one list
 * that scrolls. A topic that no longer exists says it is gone. What the
 * topic's read shows while it loads, when it failed, and when a later read
 * fails is `boardReadOnScreen`'s to decide; its line goes under the
 * messages' own.
 */
export const BoardTopicPane = ({ topicQuery, viewer, mentionNames }: BoardTopicPaneProps) => {
  const { inPlace, line } = boardReadOnScreen({
    read: topicQuery,
    loading: { label: 'Loading the topic', rows: 5 },
    failed: 'The topic did not load.',
    newOnes: 'changes to the topic',
    // Polled every thirty seconds.
    asksAgain: 'by itself',
    rows: (topic) =>
      topic === null ? (
        // Fills the pane, so the line sits at its foot here too.
        <div className="min-h-0 flex-1 overflow-y-auto">
          <BoardEmptyState title="This topic is gone">
            It may have been removed along with the member who started it.
          </BoardEmptyState>
          <div className="px-5 pb-6">
            <BackToTopics />
          </div>
        </div>
      ) : (
        <BoardMessageList
          topicId={topic.id}
          viewer={viewer}
          mentionNames={mentionNames}
          header={<TopicHeads topic={topic} viewer={viewer} />}
        />
      ),
  });

  return (
    <>
      {inPlace}
      {line}
    </>
  );
};
