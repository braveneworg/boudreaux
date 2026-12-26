/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

import { BoardAttachmentPlayer } from './board-attachment-player';
import { BoardAvatar } from './board-avatar';
import { BoardBody } from './board-body';
import { BoardHeldNotice } from './board-held-notice';
import { BoardKickButton } from './board-kick-button';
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

/** A public message's words and pictures, and the video or audio it was posted with. */
const Posted = ({
  message: { bodyHtml, pictures, attachment, author },
  variant,
}: Pick<BoardMessageProps, 'message' | 'variant'>) => (
  <>
    <BoardBody
      html={bodyHtml}
      pictures={pictures}
      className={cn('mt-0.5', variant === 'reply' && 'text-[15px]')}
    />
    {attachment !== null && (
      <BoardAttachmentPlayer
        attachment={attachment}
        author={author?.username ?? null}
        className="mt-2"
      />
    )}
  </>
);

/** The message's own content: who wrote it, when, and the body or the box that holds it back. */
const Written = ({ message, viewer, variant }: WrittenProps) => {
  const { author, status, createdAt } = message;
  const canKick = viewer?.isModerator === true && author !== null && author.id !== viewer.id;

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-2.5">
        <span
          className={cn('font-bold text-zinc-950', variant === 'reply' ? 'text-sm' : 'text-[15px]')}
        >
          {author?.username ?? 'member'}
        </span>
        <BoardTime iso={createdAt} className="text-[13px] text-zinc-700" />
        {canKick && <BoardKickButton author={author} className="ml-auto" />}
      </header>
      {status === 'APPROVED' ? (
        <Posted message={message} variant={variant} />
      ) : (
        <BoardHeldNotice message={message} viewer={viewer} />
      )}
    </>
  );
};

/**
 * One message as its reader may see it. A public one shows its votes, and
 * plays the video or audio it was posted with; one held back shows why in a
 * dashed box; a hidden one is a placeholder with
 * no author and no words, kept so the replies under it still have a place.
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
          <p className="m-0 text-[15px] text-zinc-700 italic">
            This message is hidden: its author was removed from the board.
          </p>
        ) : (
          <Written message={message} viewer={viewer} variant={variant} />
        )}
        {(isPublic || actions !== undefined) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            {isPublic && <BoardVoteButtons message={message} viewer={viewer} />}
            {actions}
          </div>
        )}
        {children}
      </div>
    </article>
  );
};
