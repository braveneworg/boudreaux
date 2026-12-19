/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { BoardMessage } from './board-message';
import { BoardThread } from './board-thread';
import { boardReplyCountLabel } from './board-topic-list-item';

interface BoardMessageItemProps {
  /** A message of the topic's own: one that is not a reply. */
  message: BoardMessageView;
  viewer: BoardViewer | null;
  /** The usernames the reply field's mention button offers. */
  mentionNames: string[];
}

/**
 * A topic's message with its thread. The thread is closed until asked for:
 * a message with replies says how many, one without offers Reply, and
 * either opens the replies and the field for a new one. A message that is
 * not public yet has no thread.
 */
export const BoardMessageItem = ({ message, viewer, mentionNames }: BoardMessageItemProps) => {
  const [open, setOpen] = useState(false);
  const threadId = useId();
  const { replyCount, status, hidden } = message;
  const hasThread = replyCount > 0 || (status === 'APPROVED' && !hidden);

  const toggle = hasThread && (
    <Button
      type="button"
      variant="ghost"
      aria-expanded={open}
      aria-controls={open ? threadId : undefined}
      className={
        replyCount > 0
          ? 'h-7.5 border-2 border-black bg-black px-2.5 text-sm font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50'
          : 'h-7.5 px-1 text-sm font-semibold text-zinc-950 underline underline-offset-4 hover:bg-transparent hover:text-zinc-600'
      }
      onClick={() => setOpen((wasOpen) => !wasOpen)}
    >
      {replyCount > 0 ? boardReplyCountLabel(replyCount) : 'Reply'}
    </Button>
  );

  return (
    <BoardMessage message={message} viewer={viewer} variant="message" actions={toggle || undefined}>
      {open && (
        <div id={threadId}>
          <BoardThread parent={message} viewer={viewer} mentionNames={mentionNames} />
        </div>
      )}
    </BoardMessage>
  );
};
