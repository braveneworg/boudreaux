/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';

import { BoardAttachmentPlayer } from './board-attachment-player';
import { BoardBody } from './board-body';
import { BoardHeldNotice } from './board-held-notice';

interface BoardMessageContentProps {
  message: BoardMessageView;
  viewer: BoardViewer | null;
  /** How the words of a public one are set. */
  className?: string;
}

/**
 * What a member posted, as its reader may see it: a public message's words
 * and pictures with its video or audio under them, or the box that holds
 * back one that is not public. The same for a message in a topic and for
 * the topic's description.
 */
export const BoardMessageContent = ({ message, viewer, className }: BoardMessageContentProps) => {
  const { status, bodyHtml, pictures, attachment, author } = message;
  if (status !== 'APPROVED') {
    return <BoardHeldNotice message={message} viewer={viewer} />;
  }

  return (
    <>
      <BoardBody html={bodyHtml} pictures={pictures} className={className} />
      {attachment !== null && (
        <BoardAttachmentPlayer
          attachment={attachment}
          author={author?.username ?? null}
          className="mt-2"
        />
      )}
    </>
  );
};
