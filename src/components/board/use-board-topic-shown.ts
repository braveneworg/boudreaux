/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { watchReaderScroll } from './board-reader-scroll';
import { watchBoardTopicInSight } from './board-topic-sight';

import type { BoardTopicOverlayHandle } from './board-topic-overlay';

/** The list that scrolls, which the topic heads. */
const LIST = '[data-board-scroller]';

/** What the reader last did about one topic: asked for it, or sent it away. */
interface TopicWish {
  topicId: string;
  isWanted: boolean;
}

/** Whether one topic was in sight in its list when it was last measured. */
interface TopicSeen {
  topicId: string;
  isInSight: boolean;
}

/** Where an open topic is for its reader, and what changes that. */
export interface BoardTopicShown {
  /** The topic is drawn over its messages. The one in the list is behind it. */
  isDrawnOver: boolean;
  /** Show topic is there: the topic is not wanted over the messages, and the one in the list is out of sight. */
  isOffered: boolean;
  /** The reader asked for the topic that is drawn over the messages: it takes the focus. */
  wasAsked: boolean;
  /** Goes on the box the topic is in, inside the list: the topic and its list are followed. */
  watchHead: (head: HTMLDivElement) => () => void;
  /** Goes on the topic drawn over the messages. */
  overlay: RefObject<BoardTopicOverlayHandle | null>;
  /** Goes on Show topic: it takes the focus when the topic was left from inside. */
  showTopic: RefObject<HTMLButtonElement | null>;
  /** The reader pressed Show topic. */
  show: () => void;
  /** The topic drawn over the messages has gone, and the focus was in it or not. */
  onHidden: (hadFocus: boolean) => void;
}

interface WantedTopic {
  isWanted: boolean;
  /** The reader pressed Show topic: the topic did not just open that way. */
  wasAsked: boolean;
  want: (isWanted: boolean) => void;
}

/** The wish that still stands for a topic: none for another topic, or for one opened again. */
const standingWish = (
  wish: TopicWish | null,
  topicId: string,
  isOpenedAgain: boolean
): TopicWish | null => (wish?.topicId === topicId && !isOpenedAgain ? wish : null);

/**
 * What the reader wants of the open topic. They want it over its messages
 * until they send it away. A topic that is opened is wanted again, whatever
 * was done with the last: another one, or the same one come back to from
 * the list of topics.
 */
const useTopicWish = (topicId: string, isAtList: boolean): WantedTopic => {
  const [wish, setWish] = useState<TopicWish | null>(null);
  const [wasAtList, setWasAtList] = useState(isAtList);
  const own = standingWish(wish, topicId, wasAtList && !isAtList);
  if (wasAtList !== isAtList) {
    setWasAtList(isAtList);
  }
  if (wish !== own) {
    setWish(own);
  }
  const want = useCallback(
    (isWanted: boolean): void => {
      setWish((was) =>
        was?.topicId === topicId && was.isWanted === isWanted ? was : { topicId, isWanted }
      );
    },
    [topicId]
  );

  return { isWanted: own?.isWanted ?? true, wasAsked: own?.isWanted === true, want };
};

/**
 * Whether an open topic is in front of its reader. It is as the topic
 * opens: where the one that heads the list is out of sight, because the
 * list opened at its newest message, the topic is drawn over the messages.
 * It goes when the reader scrolls them, or hides it, and Show topic is
 * offered in its place. Back at the top of the list the topic that heads
 * it is in sight again: the one over the messages is done with, and Show
 * topic is offered once the reader has left the top.
 *
 * A scroll the page makes itself, to a message that arrived, sends nothing
 * away (`watchReaderScroll`).
 *
 * @param isAtList - The address is at the list of topics, where a screen
 *   with one column shows that and not the topic.
 */
export const useBoardTopicShown = (topicId: string, isAtList: boolean): BoardTopicShown => {
  const { isWanted, wasAsked, want } = useTopicWish(topicId, isAtList);
  const [seen, setSeen] = useState<TopicSeen | null>(null);
  const overlay = useRef<BoardTopicOverlayHandle | null>(null);
  const showTopic = useRef<HTMLButtonElement | null>(null);
  const headBox = useRef<HTMLDivElement | null>(null);
  const givesFocusBack = useRef(false);
  // Until this topic is measured it is where it is drawn first, at the top.
  // What the last one measured says nothing of it: drawn over the messages
  // on that, it would be there for a moment in a pane that may not be on
  // screen, where nothing can be faded.
  const isInSight = seen?.topicId === topicId ? seen.isInSight : true;
  const isDrawnOver = isWanted && !isInSight;

  const onHidden = useCallback(
    (hadFocus: boolean): void => {
      givesFocusBack.current = hadFocus;
      want(false);
    },
    [want]
  );

  // A reader who was in the shown topic is not left nowhere when it goes:
  // they are at Show topic, or at the topic in the list where that is in sight.
  useEffect(() => {
    if (isDrawnOver || !givesFocusBack.current) {
      return;
    }
    givesFocusBack.current = false;
    (showTopic.current ?? headBox.current)?.focus({ preventScroll: true });
  }, [isDrawnOver]);

  // A new one for each topic, so each is measured as it is drawn.
  const watchHead = useCallback(
    (head: HTMLDivElement) => {
      const list = head.closest<HTMLElement>(LIST);
      if (list === null) {
        return () => {};
      }
      headBox.current = head;
      const stopMeasuring = watchBoardTopicInSight(list, head, (measured) => {
        setSeen((was) =>
          was?.topicId === topicId && was.isInSight === measured
            ? was
            : { topicId, isInSight: measured }
        );
        // The reader has the topic in the list again: the one over it goes.
        if (measured && overlay.current !== null) {
          onHidden(overlay.current.hasFocus());
        }
      });
      const stopListening = watchReaderScroll(list, () => {
        // Nothing scrolls in a list that all fits, as before its messages have come.
        if (list.scrollHeight <= list.clientHeight) {
          return;
        }
        // One drawn over the messages fades out first; one in the list has nothing to fade.
        if (overlay.current === null) {
          want(false);
        } else {
          overlay.current.hide();
        }
      });

      return () => {
        stopMeasuring();
        stopListening();
        headBox.current = null;
      };
    },
    [topicId, want, onHidden]
  );

  return {
    isDrawnOver,
    isOffered: !isWanted && !isInSight,
    wasAsked,
    watchHead,
    overlay,
    showTopic,
    show: () => want(true),
    onHidden,
  };
};
