/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useState } from 'react';

import { Clock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { toastBoardFailure } from './board-action-calls';
import { BoardAttachmentPlayer } from './board-attachment-player';
import { BoardBody } from './board-body';
import { BoardConfirm } from './board-confirm';
import { useBoardActions } from './use-board-actions';

interface BoardHeldNoticeProps {
  /** A message that is not public: awaiting approval, or not approved. */
  message: BoardMessageView;
  viewer: BoardViewer | null;
}

/** What held a message, as its readers are told. */
const heldReason = ({ hasLink, attachment }: BoardMessageView): string => {
  if (attachment === null) {
    return 'Has a link.';
  }

  return hasLink ? 'Has a link and an attachment.' : 'Has an attachment.';
};

/** Who can see a message that is not public, as its reader is told. */
const audience = ({ author }: BoardMessageView, viewer: BoardViewer | null): string =>
  author !== null && author.id === viewer?.id ? 'you' : (author?.username ?? 'its author');

/**
 * A message that is not public, in a dashed box that says who can see it.
 * One awaiting approval is seen by its author and the moderators, says what
 * held it, and plays the attachment it was posted with; a moderator gets Approve and Remove under it, and each asks
 * before it decides. One a moderator did not approve is seen by its author
 * alone, and says that.
 */
export const BoardHeldNotice = ({ message, viewer }: BoardHeldNoticeProps) => {
  const { decide } = useBoardActions();
  const [deciding, setDeciding] = useState(false);
  const { id, status, bodyHtml, author, attachment } = message;
  const isHeld = status === 'HELD';
  const who = audience(message, viewer);

  const settle = async (decision: 'APPROVED' | 'REMOVED'): Promise<void> => {
    setDeciding(true);
    const result = await decide({ messageId: id, status: decision });
    setDeciding(false);
    if (!result.success) {
      toastBoardFailure(result);
    }
  };

  return (
    <div className="bg-menu-item-yellow-100 mt-1 border-2 border-dashed border-black px-3 py-2.5">
      <p className="text-menu-item-yellow-300 m-0 inline-flex items-center gap-1.5 bg-black px-2 py-0.5 text-[13px] font-bold">
        <Clock aria-hidden="true" className="size-3.5" />
        {isHeld ? 'Awaiting approval' : 'Not approved'}
      </p>
      <BoardBody html={bodyHtml} className="mt-1.5" />
      {attachment !== null && (
        <BoardAttachmentPlayer
          attachment={attachment}
          author={author?.username ?? null}
          className="mt-2"
        />
      )}
      <p className="mt-1.5 text-sm text-zinc-800">
        {isHeld
          ? `${heldReason(message)} Only ${who} and moderators can see this until a moderator approves it.`
          : `A moderator did not approve this message. Only ${who} can see it.`}
      </p>
      {isHeld && viewer?.isModerator === true && (
        <div className="mt-2 flex flex-wrap gap-2">
          <BoardConfirm
            trigger={
              <Button
                type="button"
                variant="ghost"
                disabled={deciding}
                className="h-8.5 border-2 border-black bg-black px-4 text-sm font-semibold text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
              >
                Approve
              </Button>
            }
            title="Approve this message?"
            description="Everyone on the board will be able to see it."
            confirmLabel="Approve"
            onConfirm={() => settle('APPROVED')}
          />
          <BoardConfirm
            trigger={
              <Button
                type="button"
                variant="ghost"
                disabled={deciding}
                className="h-8.5 border-2 border-black bg-zinc-50 px-4 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                Remove
              </Button>
            }
            title="Remove this message?"
            description={`Only ${who} will see it, marked as not approved.${
              attachment === null ? '' : ' Its attachment will be deleted.'
            }`}
            confirmLabel="Remove"
            onConfirm={() => settle('REMOVED')}
          />
        </div>
      )}
    </div>
  );
};
