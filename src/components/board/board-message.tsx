/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAvatar } from './board-avatar';
import { BoardDeleteButton } from './board-delete-button';
import { BoardKickButton } from './board-kick-button';
import { BoardMessageContent } from './board-message-content';
import { BoardTime } from './board-time';
import { BoardVoteButtons } from './board-vote-buttons';

interface BoardMessageProps {
  message: BoardMessageView;
  /** The reader: what they may press depends on who they are. */
  viewer: BoardViewer | null;
  /** `message`: a topic's own. `reply`: one inside a thread, set smaller. */
  variant: 'message' | 'reply';
  /** What follows the votes on the row under the body: a message's thread toggle. */
  actions?: ReactNode;
  /** What sits under the message, in its column: its open thread. */
  children?: ReactNode;
}

type WrittenProps = Pick<BoardMessageProps, 'message' | 'viewer' | 'variant'>;

/**
 * What a moderator can do from a message: delete one that is public, or
 * hidden with the replies to it still there, and
 * remove its author, who is not themselves, from the board. One that waits
 * is approved or removed instead, and a description goes with its topic.
 */
const ModeratorButtons = ({ message, viewer }: Pick<BoardMessageProps, 'message' | 'viewer'>) => {
  const { id, author, isDescription, parentId, replyCount, status } = message;
  if (viewer?.isModerator !== true) {
    return null;
  }

  return (
    <span className="ml-auto flex gap-2">
      {status === 'APPROVED' && !isDescription && (
        <BoardDeleteButton
          subject={{
            kind: 'message',
            id,
            isReply: parentId !== null,
            replyCount,
            authorName: author?.username ?? null,
          }}
          viewer={viewer}
        />
      )}
      {author !== null && author.id !== viewer.id && <BoardKickButton author={author} />}
    </span>
  );
};

/** The message's own content: who wrote it, when, and the body or the box that holds it back. */
const Written = ({ message, viewer, variant }: WrittenProps) => {
  const { author, createdAt } = message;

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-2.5">
        <span
          className={cn('font-bold text-zinc-950', variant === 'reply' ? 'text-sm' : 'text-[15px]')}
        >
          {author?.username ?? 'member'}
        </span>
        <BoardTime iso={createdAt} className="text-[13px] text-zinc-700" />
        <ModeratorButtons message={message} viewer={viewer} />
      </header>
      <BoardMessageContent
        message={message}
        viewer={viewer}
        className={cn('mt-0.5', variant === 'reply' && 'text-[15px]')}
      />
    </>
  );
};

/**
 * One message as its reader may see it. A public one shows its votes, and
 * plays the video or audio it was posted with; one held back shows why in a
 * dashed box; a hidden one is a placeholder with
 * no author and no words, kept so the replies under it still have a place.
 * A moderator can delete a public or a hidden one, and remove the author of
 * a public one from the board.
 */
export const BoardMessage = ({
  message,
  viewer,
  variant,
  actions,
  children,
}: BoardMessageProps) => {
  const { author, hidden, status } = message;
  const isReply = variant === 'reply';
  const isPublic = status === 'APPROVED' && !hidden;

  return (
    <article className={cn('flex', isReply ? 'gap-2.5' : 'gap-3')}>
      <BoardAvatar
        author={author}
        size={isReply ? 30 : 40}
        className={cn(!isReply && 'shadow-zine-sm')}
      />
      <div className="min-w-0 flex-1">
        {hidden ? (
          <div className="flex items-start gap-2.5">
            <p className="m-0 min-w-0 text-[15px] text-zinc-700 italic">
              This message is hidden: its author was removed from the board.
            </p>
            <ModeratorButtons message={message} viewer={viewer} />
          </div>
        ) : (
          <Written message={message} viewer={viewer} variant={variant} />
        )}
        {(isPublic || actions !== undefined) && (
          <div data-board-votes="" className="mt-1.5 flex flex-wrap items-center gap-2.5">
            {isPublic && <BoardVoteButtons message={message} viewer={viewer} />}
            {actions}
          </div>
        )}
        {children}
      </div>
    </article>
  );
};
