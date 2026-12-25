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
  /** Whether the member cancelled it. It is on its way until the upload has finished with it. */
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

/** How a file's three steps ended. */
interface BoardUploadEnd {
  /**
   * Why the file stopped, written for the member: `null` once it is a draft
   * attachment, and for a cancelled file none of whose steps failed.
   */
  stopped: string | null;
  /** The draft attachment the file is now; `null` when it became none. */
  draftId: string | null;
}

const stoppedWith = (stopped: string | null): BoardUploadEnd => ({ stopped, draftId: null });

interface BoardUploadSteps {
  send: (options: SendOptions) => Promise<BoardUploadEnd>;
  /**
   * For once the three steps have ended, however they ended: reads the draft
   * attachment again, and asks for the removal of a file cancelled once it
   * was one.
   */
  settle: (end: BoardUploadEnd, signal: AbortSignal) => Promise<void>;
}

/**
 * One file's three steps: ask where to put it, `PUT` it there, confirm it.
 * The first and the last are Server Actions, and run as their entries say.
 *
 * A file whose signal has fired was cancelled. The `PUT` stops on the
 * signal, and no confirm is sent after it. A file cancelled later is a
 * draft attachment by then, so its removal is asked for: once its confirm
 * has answered well, or once the read that follows has answered when it was
 * cancelled during that. The removal is a Server Action too and says its
 * own refusal; a draft attachment it did not remove stays, and its row
 * offers Remove.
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
  }: SendOptions): Promise<BoardUploadEnd> => {
    const requested = await request.run({ contentType, fileSize: file.size, acceptAgreement });
    if (!requested.success) {
      return stoppedWith(requested.error);
    }

    const { uploadUrl, uploadKey } = requested.data;
    try {
      await putWithProgress(uploadUrl, file, { contentType, onProgress, signal });
    } catch (error) {
      if (isUploadAbort(error)) {
        return stoppedWith(null);
      }

      return stoppedWith(error instanceof Error ? error.message : NOT_FINISHED);
    }

    // A `PUT` that has ended cannot stop on the signal. The confirm follows it with
    // nothing in between; this keeps a cancelled file unconfirmed if that changes.
    if (signal.aborted) {
      return stoppedWith(null);
    }

    const confirmed = await confirm.run({ uploadKey, fileName: file.name });

    return confirmed.success
      ? { stopped: null, draftId: confirmed.data.attachmentId }
      : stoppedWith(confirmed.error);
  };

  const settle = async ({ draftId }: BoardUploadEnd, signal: AbortSignal): Promise<void> => {
    // Whatever happened, the server may know more now: a draft attachment, an accepted agreement.
    if (draftId === null || !signal.aborted) {
      await confirm.readAgain();
    }

    // Cancelled once it was a draft attachment, as late as during that read. Its removal reads again.
    if (draftId !== null && signal.aborted) {
      await remove.run({ attachmentId: draftId });
    }
  };

  return { send, settle };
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
 * told. A cancelled file is not confirmed, and the removal of one cancelled
 * once it was their draft attachment is asked for.
 *
 * @param mayAttach - Whether the member can attach now.
 */
export const useBoardAttachmentUpload = (mayAttach: boolean): BoardAttachmentUpload => {
  const { send, settle } = useBoardUploadSteps();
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
      const end = await send({
        file,
        contentType: accepted.contentType,
        acceptAgreement,
        signal: controller.signal,
        onProgress: (fraction) => setOnItsWay((sending) => sending && { ...sending, fraction }),
      });
      setError(end.stopped);
      await settle(end, controller.signal);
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
