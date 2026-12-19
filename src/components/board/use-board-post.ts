/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { toast } from 'sonner';

import type { BoardMessageView } from '@/lib/types/domain/board';

import { useBoardActions } from './use-board-actions';

interface BoardPostTarget {
  /** The topic the message goes in. */
  topicId: string;
  /** The message it answers; `null` for a message of the topic's own. */
  parentId: string | null;
  /** The member's draft to post with it. A reply carries none. */
  attachmentId?: string | null;
  /** Called with the message once it is posted. */
  onPosted?: (message: BoardMessageView) => void;
}

/**
 * The editor's `onSend` for one place on the board. It resolves to `null`
 * once the message is posted, or to the reason it was refused. A message
 * held for a moderator is posted all the same, and its author is told so.
 *
 * @returns The function that posts a body to that place.
 */
export const useBoardPost = ({
  topicId,
  parentId,
  attachmentId = null,
  onPosted,
}: BoardPostTarget): ((bodyHtml: string) => Promise<string | null>) => {
  const { post } = useBoardActions();

  return async (bodyHtml) => {
    const result = await post({
      topicId,
      parentId,
      bodyHtml,
      ...(attachmentId !== null && { attachmentId }),
    });
    if (!result.success) {
      return result.error;
    }

    if (result.data.status === 'HELD') {
      toast.message('A moderator will look at your message before anyone else can see it.');
    }
    onPosted?.(result.data);

    return null;
  };
};
