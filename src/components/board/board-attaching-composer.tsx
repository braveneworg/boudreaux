/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useBoardDraftAttachmentQuery } from '@/hooks/queries/use-board-draft-attachment-query';
import type { BoardMessageView } from '@/lib/types/domain/board';

import { BoardAttachmentRow } from './board-attachment-row';
import { BoardEditor } from './board-editor';
import { useBoardAttachmentUpload } from './use-board-attachment-upload';
import { useBoardPost } from './use-board-post';

interface BoardAttachingComposerProps {
  /** The topic on screen, which the message goes to. */
  topic: { id: string; title: string };
  /** The usernames the mention button offers. */
  mentionNames: string[];
  /** Called with the member's message once it is posted. */
  onPosted: (message: BoardMessageView) => void;
  /** Whether a message of theirs that carries an attachment waits for a moderator. */
  isHeld: boolean;
}

/**
 * The composer of a member who can attach video and audio (ADR-0034): the
 * board's editor with the attachment row under it. The member's draft, once
 * it is ready, is posted with the message they send.
 *
 * A file that is still on its way, being processed or failed never holds a
 * message back: the message goes without it, as the row says, and a file
 * that becomes ready goes with the next one. A message that carried a draft
 * and was refused reads the draft again, since the refusal may be that it
 * is gone.
 */
export const BoardAttachingComposer = ({
  topic,
  mentionNames,
  onPosted,
  isHeld,
}: BoardAttachingComposerProps) => {
  const { data: state, isError, refetch } = useBoardDraftAttachmentQuery();
  const upload = useBoardAttachmentUpload();
  const draft = state?.draft ?? null;
  const attachmentId = draft?.state === 'ready' ? draft.id : null;
  const post = useBoardPost({ topicId: topic.id, parentId: null, attachmentId, onPosted });
  const label = `Message ${topic.title}`;

  const send = async (bodyHtml: string): Promise<string | null> => {
    const refused = await post(bodyHtml);
    if (refused !== null && attachmentId !== null) {
      void refetch();
    }

    return refused;
  };

  return (
    <BoardEditor
      variant="composer"
      label={label}
      placeholder={label}
      sendLabel="Send"
      mentionNames={mentionNames}
      onSend={send}
      below={
        <BoardAttachmentRow
          state={state}
          readFailed={isError}
          onReadAgain={() => void refetch()}
          upload={upload}
          isHeld={isHeld}
        />
      }
    />
  );
};
