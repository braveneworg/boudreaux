/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useRef, useState } from 'react';

import { acceptedAttachmentType } from '@fakefour/job-contract';
import { toast } from 'sonner';

import { boardAttachmentKindOrRefusal } from '@/lib/board/board-attachment-rules';
import { BOARD_ATTACHMENT_TYPE_MESSAGE } from '@/lib/constants/board-attachments';
import { isUploadAbort, putWithProgress } from '@/lib/utils/put-with-progress';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';

const NOT_FINISHED = 'The upload did not finish. Try the file again.';

/** What a member is told when the file on its way was cancelled because they can no longer attach. */
const cancelledWithTheLeave = (fileName: string): string =>
  `You can no longer attach video and audio, so the upload of ${fileName} was cancelled.`;

/** A file on its way to becoming the member's draft. */
export interface BoardUploadInFlight {
  fileName: string;
  /** How much has been sent, from 0 to 1. */
  fraction: number;
  /** Whether the member cancelled it. It is on its way until its steps have ended all the same. */
  cancelled: boolean;
}

interface BoardAttachmentUpload {
  /** The file on its way; `null` when none is. */
  onItsWay: BoardUploadInFlight | null;
  /** Why the last file did not become a draft; `null` when it did, or none was tried. */
  error: string | null;
  /**
   * Upload one file and make it the member's draft. Does nothing while
   * another is on its way.
   *
   * @param acceptAgreement - Whether the member accepts the upload agreement with it.
   */
  attach: (file: File, acceptAgreement: boolean) => Promise<void>;
  /** Cancel the file on its way, and clear what was said about the last one. */
  cancel: () => void;
}

/** The type a file is uploaded as, or why the board does not take it. */
const typeOrRefusal = (file: File): { contentType: string } | { refusal: string } => {
  const contentType = acceptedAttachmentType(file.type, file.name);
  if (contentType === null) {
    return { refusal: BOARD_ATTACHMENT_TYPE_MESSAGE };
  }

  const accepted = boardAttachmentKindOrRefusal(contentType, file.size);

  return 'refusal' in accepted ? accepted : { contentType };
};

interface SendOptions {
  file: File;
  /** The accepted type the upload is signed with and sent as. */
  contentType: string;
  acceptAgreement: boolean;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

interface BoardUploadSteps {
  /**
   * Resolves to why the file stopped, written for the member: `null` once
   * the file is a draft, and for a cancelled file none of whose steps failed.
   */
  send: (options: SendOptions) => Promise<string | null>;
  /** For once the steps have ended, however they ended. */
  readDraftAgain: () => Promise<void>;
}

/**
 * One file's three steps: ask where to put it, `PUT` it there, confirm it.
 * The first and the last are Server Actions, and run as their entries say.
 *
 * A file whose signal has fired was cancelled, and is not left as a draft.
 * The `PUT` stops on the signal. No confirm is sent for a file cancelled
 * before that; one cancelled once its confirm had gone is removed when the
 * confirm answers well, by a Server Action that says its own refusal.
 */
const useBoardUploadSteps = (): BoardUploadSteps => {
  const request = useBoardAction(BOARD_ACTIONS.requestUpload);
  const confirm = useBoardAction(BOARD_ACTIONS.confirmUpload);
  const remove = useBoardAction(BOARD_ACTIONS.removeDraft);

  const send = async ({
    file,
    contentType,
    acceptAgreement,
    signal,
    onProgress,
  }: SendOptions): Promise<string | null> => {
    const requested = await request.run({ contentType, fileSize: file.size, acceptAgreement });
    if (!requested.success) {
      return requested.error;
    }

    const { uploadUrl, uploadKey } = requested.data;
    try {
      await putWithProgress(uploadUrl, file, { contentType, onProgress, signal });
    } catch (error) {
      if (isUploadAbort(error)) {
        return null;
      }

      return error instanceof Error ? error.message : NOT_FINISHED;
    }

    // Cancelled with no `PUT` in flight to stop: before it began, or as it ended.
    if (signal.aborted) {
      return null;
    }

    const confirmed = await confirm.run({ uploadKey, fileName: file.name });
    if (!confirmed.success) {
      return confirmed.error;
    }

    // Cancelled once the confirm had gone: the file is a draft nobody wants.
    if (signal.aborted) {
      await remove.run({ attachmentId: confirmed.data.attachmentId });
    }

    return null;
  };

  return { send, readDraftAgain: confirm.readAgain };
};

/**
 * Uploads the one file a member attaches to their next message (ADR-0034):
 * straight from the browser to the private bucket, then confirmed, which
 * makes it their draft and starts its re-encode. The draft itself is the
 * server's to report, so once a file has been sent this reads the draft
 * again and holds nothing.
 *
 * A file the board does not take is refused here, by the rule the server
 * holds, before anything is asked for.
 *
 * The composer holds this for as long as the board is open, so a file on
 * its way is the member's whichever topic they open. It is cancelled when
 * they leave the board, and when they can no longer attach, which they are
 * told. A cancelled file is not left as their draft, whichever step it had
 * reached.
 *
 * @param mayAttach - Whether the member can attach now.
 */
export const useBoardAttachmentUpload = (mayAttach: boolean): BoardAttachmentUpload => {
  const { send, readDraftAgain } = useBoardUploadSteps();
  const [onItsWay, setOnItsWay] = useState<BoardUploadInFlight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<{ controller: AbortController; fileName: string } | null>(null);

  // Leaving the board: nobody is left to post the file.
  useEffect(() => () => inFlight.current?.controller.abort(), []);

  useEffect(() => {
    const sending = inFlight.current;
    // A file already cancelled is still here until its request settles: it is told of once.
    if (mayAttach || sending === null || sending.controller.signal.aborted) {
      return;
    }

    sending.controller.abort();
    toast.message(cancelledWithTheLeave(sending.fileName));
  }, [mayAttach]);

  const attach = async (file: File, acceptAgreement: boolean): Promise<void> => {
    if (inFlight.current !== null) {
      return;
    }

    const accepted = typeOrRefusal(file);
    if ('refusal' in accepted) {
      setError(accepted.refusal);
      return;
    }

    const controller = new AbortController();
    inFlight.current = { controller, fileName: file.name };
    setError(null);
    setOnItsWay({ fileName: file.name, fraction: 0, cancelled: false });

    try {
      const stopped = await send({
        file,
        contentType: accepted.contentType,
        acceptAgreement,
        signal: controller.signal,
        onProgress: (fraction) => setOnItsWay((sending) => sending && { ...sending, fraction }),
      });
      setError(stopped);
      // Whatever happened, the server may know more now: a draft, an accepted agreement.
      await readDraftAgain();
    } finally {
      inFlight.current = null;
      setOnItsWay(null);
    }
  };

  const cancel = (): void => {
    inFlight.current?.controller.abort();
    setOnItsWay((sending) => sending && { ...sending, cancelled: true });
    setError(null);
  };

  return { onItsWay, error, attach, cancel };
};
