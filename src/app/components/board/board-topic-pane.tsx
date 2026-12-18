/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ArrowLeft } from 'lucide-react';

import type { BoardTopicView, BoardViewer } from '@/lib/types/domain/board';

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
  <BoardLink to={{}} className={BOARD_BACK_LINK_CLASS}>
    <ArrowLeft aria-hidden="true" className="size-4" />
    Back to topics
  </BoardLink>
);

/**
 * An open topic: its header over its messages. While the topic is being
 * read it says so; a topic that could not be read offers another try, and
 * one that no longer exists says it is gone. A refresh that fails leaves
 * the topic on screen.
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
      <>
        <div className="border-t-2 border-black px-5 py-2 md:hidden">
          <BackToTopics />
        </div>
        <BoardTopicHeader topic={topic} className="max-md:border-t" />
        <BoardMessageList
          topicId={topic.id}
          viewer={viewer}
          mentionNames={mentionNames}
          jumpToken={jumpToken}
        />
      </>
    );
  }

  if (isPending) {
    return (
      <BoardLoadingRows label="Loading the topic" rows={5} className="border-t-2 border-black" />
    );
  }

  return isError ? (
    <BoardErrorState
      message="The topic did not load."
      onRetry={() => void refetch()}
      className="border-t-2 border-black"
    />
  ) : (
    <div className="border-t-2 border-black">
      <BoardEmptyState title="This topic is gone">
        It may have been removed along with the member who started it.
      </BoardEmptyState>
      <div className="px-5 pb-6">
        <BackToTopics />
      </div>
    </div>
  );
};
