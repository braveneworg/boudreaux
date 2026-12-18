/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ArrowLeft } from 'lucide-react';

import type { BoardTopicView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardMessageList } from './board-message-list';
import { BoardEmptyState, BoardErrorState, BoardLoadingRows } from './board-states';
import { BoardTopicHeader } from './board-topic-header';
import { BOARD_BACK_LINK_CLASS } from './board-view-frame';
import { BoardLink } from './use-board-location';

interface BoardTopicPaneProps {
  /** The open topic as its query answers: `null` data is a topic that no longer exists. */
  topicQuery: {
    data: BoardTopicView | null | undefined;
    isPending: boolean;
    isError: boolean;
    refetch: () => unknown;
  };
  viewer: BoardViewer | null;
  /** The usernames a reply field's mention button offers. */
  mentionNames: string[];
  /** Counts the reader's own posts: a new value scrolls the messages to the newest. */
  jumpToken: number;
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
  'md:[@media(min-height:56rem)]:sticky md:[@media(min-height:56rem)]:top-0 md:[@media(min-height:56rem)]:z-10';

/**
 * Where one column fits, the bar that stays over the messages: the way
 * back, and the topic's name for when its header has scrolled away. The
 * name is for the eye: the header's heading already says it.
 */
const TopicBar = ({ title }: Pick<BoardTopicView, 'title'>) => (
  <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-black bg-zinc-50 px-5 py-2 md:hidden">
    <BackToTopics />
    <span aria-hidden="true" className="min-w-0 flex-1 truncate text-right text-sm text-zinc-800">
      {title}
    </span>
  </div>
);

/**
 * An open topic: its header and its messages, in one list that scrolls.
 * While the topic is being read it says so; a topic that could not be read
 * offers another try, and one that no longer exists says it is gone. A
 * refresh that fails leaves the topic on screen.
 */
export const BoardTopicPane = ({
  topicQuery,
  viewer,
  mentionNames,
  jumpToken,
}: BoardTopicPaneProps) => {
  const { data: topic, isPending, isError, refetch } = topicQuery;
  if (topic) {
    return (
      <BoardMessageList
        topicId={topic.id}
        viewer={viewer}
        mentionNames={mentionNames}
        jumpToken={jumpToken}
        header={
          <>
            <TopicBar title={topic.title} />
            <BoardTopicHeader topic={topic} className={STAYS_WHEN_ROOMY} />
          </>
        }
      />
    );
  }

  if (isPending) {
    return <BoardLoadingRows label="Loading the topic" rows={5} />;
  }

  return isError ? (
    <BoardErrorState message="The topic did not load." onRetry={() => void refetch()} />
  ) : (
    <div>
      <BoardEmptyState title="This topic is gone">
        It may have been removed along with the member who started it.
      </BoardEmptyState>
      <div className="px-5 pb-6">
        <BackToTopics />
      </div>
    </div>
  );
};
