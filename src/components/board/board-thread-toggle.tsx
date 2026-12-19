/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { ChevronDown, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { boardReplyCountLabel } from './board-topic-list-item';

interface BoardThreadToggleProps {
  /** How many replies the message has: it says so, or offers Reply when there are none. */
  replyCount: number;
  /** The thread is open. */
  isOpen: boolean;
  /** The thread was asked for, and its replies are still being read. */
  isLoading: boolean;
  /** The id of the thread it opens and shuts. */
  threadId: string;
  onPress: () => void;
}

/**
 * The button under a message that opens its thread and shuts it again. On a
 * message with replies it carries an arrow that turns over when the thread
 * opens; while the replies are read it is marked busy and shows a spinner.
 */
export const BoardThreadToggle = ({
  replyCount,
  isOpen,
  isLoading,
  threadId,
  onPress,
}: BoardThreadToggleProps) => {
  const hasReplies = replyCount > 0;

  return (
    <Button
      type="button"
      variant="ghost"
      aria-expanded={isOpen}
      aria-controls={isOpen ? threadId : undefined}
      aria-busy={isLoading}
      className={cn(
        'h-7.5 gap-1.5 text-sm font-semibold',
        hasReplies
          ? 'border-2 border-black bg-black px-2.5 text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50'
          : 'px-1 text-zinc-950 underline underline-offset-4 hover:bg-transparent hover:text-zinc-600'
      )}
      onClick={onPress}
    >
      {hasReplies ? boardReplyCountLabel(replyCount) : 'Reply'}
      {isLoading && <Loader2 aria-hidden className="size-3.5 animate-spin" />}
      {hasReplies && !isLoading && (
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 transition-transform duration-200 motion-reduce:transition-none',
            isOpen && 'rotate-180'
          )}
        />
      )}
    </Button>
  );
};
