/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { useBoardRepliesQuery } from '@/hooks/queries/use-board-replies-query';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { BoardMessage } from './board-message';
import { BoardThread } from './board-thread';
import { BoardThreadToggle } from './board-thread-toggle';

interface BoardMessageItemProps {
  /** A message of the topic's own: one that is not a reply. */
  message: BoardMessageView;
  viewer: BoardViewer | null;
  /** The usernames the reply field's mention button offers. */
  mentionNames: string[];
}

/** Where a thread stands: shut, asked for with its replies still being read, or open. */
type ThreadStage = 'shut' | 'waiting' | 'open';

/**
 * The box a thread slides open and shut in. The browser runs the slide from
 * a keyframe over the height the thread was measured at, and React does
 * nothing between its frames; a reader who asked for less motion gets none.
 *
 * The box clips what it holds, and goes on clipping once it is open, so the
 * thread sits a little inside its right and bottom edges: the reply field's
 * focus outline is drawn outside the field and would be cut off. That room
 * is not the box's own padding, or the box could not shrink to nothing.
 */
const THREAD_SLIDE =
  'overflow-hidden motion-safe:data-[state=closed]:animate-collapsible-up motion-safe:data-[state=open]:animate-collapsible-down';

/**
 * A topic's message with its thread. The thread is shut until asked for: a
 * message with replies says how many, one without offers Reply, and either
 * slides open the replies and the field for a new one. Pressed again, it
 * slides them shut. A message that is not public yet has no thread.
 *
 * The replies are read when the thread is asked for, and the thread opens
 * once they are in hand: it slides to a height measured as it opens, and
 * replies arriving in the middle of that would make it jump. They are kept
 * current while it stays open.
 */
export const BoardMessageItem = ({ message, viewer, mentionNames }: BoardMessageItemProps) => {
  const [stage, setStage] = useState<ThreadStage>('shut');
  const threadId = useId();
  const repliesQuery = useBoardRepliesQuery(message.id, { enabled: stage !== 'shut' });
  const { isPending } = repliesQuery;
  // The replies are read, or have failed to load: the thread opens. From
  // here only its reader shuts it. Asking again after a failure makes the
  // read pending once more, and the thread says so where it is.
  if (stage === 'waiting' && !isPending) {
    setStage('open');
  }
  const { replyCount, status, hidden } = message;
  const hasThread = replyCount > 0 || (status === 'APPROVED' && !hidden);
  const isOpen = stage === 'open';
  const isWaiting = stage === 'waiting';

  const toggle = hasThread ? (
    <BoardThreadToggle
      replyCount={replyCount}
      isOpen={isOpen}
      isLoading={isWaiting}
      threadId={threadId}
      onPress={() => setStage((now) => (now === 'shut' ? 'waiting' : 'shut'))}
    />
  ) : undefined;

  return (
    <BoardMessage message={message} viewer={viewer} variant="message" actions={toggle}>
      {hasThread && (
        <Collapsible open={isOpen}>
          {isWaiting && (
            <span role="status" className="sr-only">
              Loading replies
            </span>
          )}
          <CollapsibleContent id={threadId} className={THREAD_SLIDE}>
            <div className="pr-1.5 pb-1.5">
              <BoardThread
                parent={message}
                viewer={viewer}
                mentionNames={mentionNames}
                repliesQuery={repliesQuery}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </BoardMessage>
  );
};
