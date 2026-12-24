/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { createContext } from 'react';
import type { ReactNode } from 'react';

import { useBoardDraftAttachmentQuery } from '@/hooks/queries/use-board-draft-attachment-query';
import type { BoardAttaches } from '@/lib/constants/board-attachments';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';
import { useBoardAttachmentUpload } from './use-board-attachment-upload';

import type { BoardComposerAttachment } from './board-composer';

/**
 * What `board-composer` hands whoever attaches: `null` for a reader who
 * cannot. `undefined` where no composer is mounted, as in each of the
 * composer's contexts.
 */
export const BoardComposerAttachmentContext = createContext<
  BoardComposerAttachment | null | undefined
>(undefined);

interface BoardComposerAttachmentPartProps {
  /** How the member attaches; `never` for anyone who cannot. */
  attaches: BoardAttaches;
  children: ReactNode;
}

/**
 * The half of the composer that attaches (ADR-0034): the member's draft
 * attachment, which is the server's to report and is read here, and the file
 * on its way to becoming one. Both are the member's and neither is a
 * topic's, so they are held here, above every bar that shows them.
 *
 * It is read only for a member who can attach, and asked for again on a
 * timer while it is processing, whether or not a bar is on screen.
 */
export const BoardComposerAttachmentPart = ({
  attaches,
  children,
}: BoardComposerAttachmentPartProps) => {
  const mayAttach = attaches !== 'never';
  const { data: state, isError, refetch } = useBoardDraftAttachmentQuery({ enabled: mayAttach });
  const { onItsWay, error, attach, cancel } = useBoardAttachmentUpload(mayAttach);
  const removeDraft = useBoardAction(BOARD_ACTIONS.removeDraft);

  const remove = async (): Promise<void> => {
    const attachmentId = state?.draft?.id;
    if (attachmentId === undefined) {
      return;
    }

    await removeDraft.run({ attachmentId });
  };

  const attachment: BoardComposerAttachment | null = mayAttach
    ? {
        state,
        readFailed: isError,
        readAgain: () => void refetch(),
        onItsWay,
        error,
        isHeld: attaches === 'held',
        removing: removeDraft.busy,
        attach: (file, acceptAgreement) => void attach(file, acceptAgreement),
        cancel,
        remove: () => void remove(),
      }
    : null;

  return (
    <BoardComposerAttachmentContext.Provider value={attachment}>
      {children}
    </BoardComposerAttachmentContext.Provider>
  );
};
