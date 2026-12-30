/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ArrowLeft } from 'lucide-react';

import { getZineAccentClass } from '@/components/ui/zine-panel';
import { isBriefBoardDescription } from '@/lib/board/board-description';
import { isBoardAtList } from '@/lib/board/board-paths';
import type { BoardTopicView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardDeleteButton } from './board-delete-button';
import { BoardMessageList } from './board-message-list';
import { boardReadOnScreen } from './board-read';
import { BoardEmptyState } from './board-states';
import { BoardTopicDescription } from './board-topic-description';
import { BoardTopicHeader } from './board-topic-header';
import { BoardShowTopicButton, BoardTopicOverlay } from './board-topic-overlay';
import { BOARD_BACK_LINK_CLASS } from './board-view-frame';
import { BoardLink, useBoardLocation } from './use-board-location';
import { useBoardTopicShown } from './use-board-topic-shown';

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

interface TopicProps {
  topic: BoardTopicView;
  viewer: BoardViewer | null;
}

// The bar's measures, kept together: its height is in three of them, and
// what goes in the bar or under it is placed by it.
/** The bar is 2.3125rem tall, and leaves its right end free for Show topic. */
const BAR_BOX_CLASS = 'h-9.25 pr-34 pl-5';
/** Show topic: in the bar where there is one, at the top right of the messages from `md`. */
const SHOW_TOPIC_PLACE_CLASS = 'top-1 h-7 md:top-2 md:h-8';
/** The shown topic: under the bar where there is one, and no taller than the rest of the list. */
const SHOWN_TOPIC_PLACE_CLASS = 'top-9.25 max-h-[calc(100%-2.3125rem)] md:top-0 md:max-h-full';

/**
 * Where one column fits, the bar that stays over the messages: the way
 * back, and the topic's name for when its header has scrolled away. The
 * name is for the eye: the header's heading already says it. Show topic
 * stays over its right end once the topic has gone, and covers no message.
 */
const TopicBar = ({ title }: Pick<BoardTopicView, 'title'>) => (
  <div
    data-board-heads=""
    className={cn(
      'sticky top-0 z-10 flex items-center gap-3 border-b border-black bg-zinc-50 md:hidden',
      BAR_BOX_CLASS
    )}
  >
    <BackToTopics />
    <span aria-hidden="true" className="min-w-0 flex-1 truncate text-right text-sm text-zinc-800">
      {title}
    </span>
  </div>
);

/**
 * What heads an open topic's messages: its header, and what it is for. A
 * few paragraphs of words are part of the header; a longer description, one
 * with pictures, video or audio, or one that waits, goes under it.
 */
const TopicHead = ({ topic, viewer }: TopicProps) => {
  const { go } = useBoardLocation();
  const about = <BoardTopicDescription topic={topic} viewer={viewer} />;
  const isBrief = isBriefBoardDescription(topic);

  return (
    <>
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
      />
      {/* Always there, so the list hears of a description that comes once it is approved. */}
      <div data-board-scroll-watch="">
        {!isBrief && <div className="border-b border-black bg-zinc-50 px-5 py-3.5">{about}</div>}
      </div>
    </>
  );
};

/**
 * An open topic with its messages, in one list that scrolls. The topic
 * heads the messages and scrolls away with them, so they have the pane. As
 * it opens the topic is in sight all the same, drawn over the messages when
 * the list opened further down; it goes when the reader scrolls, and Show
 * topic brings it back (`useBoardTopicShown`).
 */
const OpenTopic = ({ topic, viewer, mentionNames }: TopicProps & { mentionNames: string[] }) => {
  const shown = useBoardTopicShown(topic.id, isBoardAtList(useBoardLocation()));
  const head = <TopicHead topic={topic} viewer={viewer} />;

  return (
    <BoardMessageList
      topicId={topic.id}
      viewer={viewer}
      mentionNames={mentionNames}
      header={
        <>
          <TopicBar title={topic.title} />
          {/* Out of reach while it is shown over the list, so a reader meets
              the topic once: of a pointer and the keyboard, and of a screen
              reader in a browser that does not know `inert` too. It takes
              the focus from a shown one that goes as this comes into sight. */}
          <div
            ref={shown.watchHead}
            data-board-topic-head=""
            tabIndex={-1}
            className="outline-none"
            inert={shown.isDrawnOver}
            aria-hidden={shown.isDrawnOver || undefined}
          >
            {head}
          </div>
          {shown.isOffered && (
            <BoardShowTopicButton
              ref={shown.showTopic}
              onPress={shown.show}
              className={SHOW_TOPIC_PLACE_CLASS}
            />
          )}
        </>
      }
      before={
        shown.isDrawnOver && (
          <BoardTopicOverlay
            // Each topic's own: one on its way out says nothing of the next.
            key={topic.id}
            ref={shown.overlay}
            takesFocus={shown.wasAsked}
            onHidden={shown.onHidden}
            className={cn(getZineAccentClass(topic.accent), SHOWN_TOPIC_PLACE_CLASS)}
          >
            {head}
          </BoardTopicOverlay>
        )
      }
    />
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
            A moderator deleted it, or removed the member who started it.
          </BoardEmptyState>
          <div className="px-5 pb-6">
            <BackToTopics />
          </div>
        </div>
      ) : (
        <OpenTopic topic={topic} viewer={viewer} mentionNames={mentionNames} />
      ),
  });

  return (
    <>
      {inPlace}
      {line}
    </>
  );
};
