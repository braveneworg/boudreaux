/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { boardTakePartRefusal } from '@/lib/board/board-take-part';
import type { BoardMessageView, BoardViewerState } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAttachingComposer } from './board-attaching-composer';
import { BoardEditor } from './board-editor';
import { BoardTakePartNotice } from './board-take-part-notice';
import { useBoardPost } from './use-board-post';

interface OpenTopic {
  id: string;
  title: string;
}

interface BoardComposerBarProps {
  /** Who is looking; `undefined` while that is loading. */
  viewerState: BoardViewerState | undefined;
  /** The topic on screen, which a message goes to; `null` when none is. */
  topic: OpenTopic | null;
  /** The usernames the mention button offers. */
  mentionNames: string[];
  /** Called with the reader's message once it is posted. */
  onPosted: (message: BoardMessageView) => void;
  className?: string;
}

type ComposerProps = Pick<BoardComposerBarProps, 'mentionNames' | 'onPosted'> & {
  topic: OpenTopic;
};

const Composer = ({ topic, mentionNames, onPosted }: ComposerProps) => {
  const send = useBoardPost({ topicId: topic.id, parentId: null, onPosted });
  const label = `Message ${topic.title}`;

  return (
    <BoardEditor
      variant="composer"
      label={label}
      placeholder={label}
      sendLabel="Send"
      mentionNames={mentionNames}
      onSend={send}
    />
  );
};

/**
 * The bar under the board where a message for the open topic is written.
 * A reader who cannot take part is told why in its place, with the link
 * that puts it right; a member with no topic open is told to open one. A
 * member who can attach video and audio gets the composer that attaches.
 */
export const BoardComposerBar = ({
  viewerState,
  topic,
  mentionNames,
  onPosted,
  className,
}: BoardComposerBarProps) => {
  const refusal = viewerState === undefined ? null : boardTakePartRefusal(viewerState.viewer);

  const content = (): ReactNode => {
    if (viewerState === undefined) {
      return <Skeleton aria-hidden="true" className="h-14 rounded-none bg-black/10" />;
    }

    if (refusal !== null) {
      return <BoardTakePartNotice refusal={refusal} className="py-3.5" />;
    }

    if (topic === null) {
      return <p className="m-0 py-3.5 text-base text-zinc-950">Open a topic to write in it.</p>;
    }

    // Each is keyed by the topic: what is written belongs to the topic it was written in.
    const attaches = viewerState.viewer?.attaches ?? 'never';

    return attaches === 'never' ? (
      <Composer key={topic.id} topic={topic} mentionNames={mentionNames} onPosted={onPosted} />
    ) : (
      <BoardAttachingComposer
        key={topic.id}
        topic={topic}
        mentionNames={mentionNames}
        onPosted={onPosted}
        isHeld={attaches === 'held'}
      />
    );
  };

  return (
    <footer
      className={cn(
        'bg-menu-item-tan-200 border-t-2 border-black px-4 pt-3 pb-3.5 md:px-7',
        className
      )}
    >
      {content()}
    </footer>
  );
};
