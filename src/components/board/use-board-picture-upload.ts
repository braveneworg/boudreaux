/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useRef, useState } from 'react';

import { acceptedAttachmentType } from '@fakefour/job-contract';

import { useBoardPictureQuery } from '@/hooks/queries/use-board-picture-query';
import { boardPictureRefusal } from '@/lib/board/board-picture-rules';
import { BOARD_PICTURE_TYPE_MESSAGE } from '@/lib/constants/board-pictures';
import type { BoardActionResult } from '@/lib/types/domain/board';
import type { AttachmentUploadTarget } from '@/lib/types/domain/board-attachment';
import type { BoardPictureUploadState } from '@/lib/types/domain/board-picture';
import { isUploadAbort, putWithProgress } from '@/lib/utils/put-with-progress';
import type {
  ConfirmBoardPictureInput,
  RequestBoardUploadInput,
} from '@/lib/validation/board-attachment-schema';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';

import type { BoardActionRun } from './use-board-action';

const NOT_FINISHED = 'The upload did not finish. Try the picture again.';
const NOT_PROCESSED = 'That picture could not be processed. Try another one.';

/** A picture on its way into a message. */
export interface BoardPictureInHand {
  file: File;
  /** The file as the browser shows it, before the board can. */
  previewUrl: string;
  /** Sent to the store, then written again by the re-encode, then ready to insert. */
  stage: 'sending' | 'processing' | 'ready' | 'failed';
  /** How much has been sent, from 0 to 1. */
  fraction: number;
  /** The picture once it is stored; `null` until then. */
  pictureId: string | null;
}

export interface BoardPictureUpload {
  picture: BoardPictureInHand | null;
  /** Why the last file did not become a picture; `null` when it did, or none was tried. */
  error: string | null;
  /**
   * Upload a file in place of the one in hand.
   *
   * @param acceptAgreement - Whether the member accepts the upload agreement with it.
   */
  upload: (file: File, acceptAgreement: boolean) => Promise<void>;
  /** Let go of the picture in hand, and stop it if it is on its way. */
  clear: () => void;
}

/** The type a file is uploaded as, or why the board does not take it. */
const typeOrRefusal = (file: File): { contentType: string } | { refusal: string } => {
  const contentType = acceptedAttachmentType(file.type, file.name);
  const refusal =
    contentType === null ? BOARD_PICTURE_TYPE_MESSAGE : boardPictureRefusal(contentType, file.size);

  return contentType === null || refusal !== null
    ? { refusal: refusal ?? BOARD_PICTURE_TYPE_MESSAGE }
    : { contentType };
};

interface PictureOnItsWay {
  file: File;
  contentType: string;
  acceptAgreement: boolean;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

/** The two actions an upload takes, as the hook runs them. */
interface PictureActions {
  request: BoardActionRun<
    RequestBoardUploadInput,
    BoardActionResult<AttachmentUploadTarget>
  >['run'];
  confirm: BoardActionRun<
    ConfirmBoardPictureInput,
    BoardActionResult<{ pictureId: string }>
  >['run'];
}

/**
 * Take one file to the board: ask for an address, send it there, confirm
 * it. Resolves to the stored picture's id, or to why there is none; `null`
 * for one that was stopped.
 */
const sendPicture = async (
  { request, confirm }: PictureActions,
  { file, contentType, acceptAgreement, signal, onProgress }: PictureOnItsWay
): Promise<{ pictureId: string } | { stopped: string | null }> => {
  const requested = await request({ contentType, fileSize: file.size, acceptAgreement });
  if (!requested.success) {
    return { stopped: requested.error };
  }

  const { uploadUrl, uploadKey } = requested.data;
  try {
    await putWithProgress(uploadUrl, file, { contentType, signal, onProgress });
  } catch (failure) {
    return { stopped: isUploadAbort(failure) ? null : NOT_FINISHED };
  }

  if (signal.aborted) {
    return { stopped: null };
  }

  const confirmed = await confirm({ uploadKey });

  return confirmed.success ? { pictureId: confirmed.data.pictureId } : { stopped: confirmed.error };
};

/**
 * What to show of the picture in hand, once the server has said where the
 * stored one stands. Until then it stands where the browser left it.
 */
const withServerState = (
  picture: BoardPictureInHand | null,
  stored: BoardPictureUploadState | undefined
): { picture: BoardPictureInHand | null; failure: string | null } => {
  if (picture === null || stored === undefined || stored.id !== picture.pictureId) {
    return { picture, failure: null };
  }

  return {
    picture: { ...picture, stage: stored.state },
    failure: stored.state === 'failed' ? (stored.error ?? NOT_PROCESSED) : null,
  };
};

/**
 * Uploads one picture for a message (ADR-0039): straight from the browser
 * to the private bucket, then confirmed, then watched until its re-encode
 * is done. A file the board does not take is refused here, by the rule the
 * server holds, before anything is asked for.
 *
 * It holds one picture at a time, and another file takes its place. One
 * still on its way when the dialog closes is stopped; one that was stored
 * and never posted is the server's to clear away.
 */
export const useBoardPictureUpload = (): BoardPictureUpload => {
  const request = useBoardAction(BOARD_ACTIONS.requestPicture);
  const confirm = useBoardAction(BOARD_ACTIONS.confirmPicture);
  const [picture, setPicture] = useState<BoardPictureInHand | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onItsWay = useRef<AbortController | null>(null);
  const { data: stored } = useBoardPictureQuery(picture?.pictureId ?? null);
  const previewUrl = picture?.previewUrl;

  useEffect(() => () => onItsWay.current?.abort(), []);
  useEffect(
    () => () => {
      if (previewUrl !== undefined) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl]
  );

  const clear = (): void => {
    onItsWay.current?.abort();
    setPicture(null);
    setError(null);
  };

  const upload = async (file: File, acceptAgreement: boolean): Promise<void> => {
    clear();
    const accepted = typeOrRefusal(file);
    if ('refusal' in accepted) {
      setError(accepted.refusal);
      return;
    }

    const controller = new AbortController();
    onItsWay.current = controller;
    setPicture({
      file,
      previewUrl: URL.createObjectURL(file),
      stage: 'sending',
      fraction: 0,
      pictureId: null,
    });

    const end = await sendPicture(
      { request: request.run, confirm: confirm.run },
      {
        file,
        contentType: accepted.contentType,
        acceptAgreement,
        signal: controller.signal,
        onProgress: (fraction) =>
          setPicture((now) => (now?.file === file ? { ...now, fraction } : now)),
      }
    );
    // Another file took its place, or nobody is waiting for it any more.
    if (controller.signal.aborted) {
      return;
    }

    if ('pictureId' in end) {
      setPicture(
        (now) => now && { ...now, stage: 'processing', fraction: 1, pictureId: end.pictureId }
      );
    } else {
      setPicture(null);
      setError(end.stopped);
    }
  };

  const shown = withServerState(picture, stored);

  return { picture: shown.picture, error: shown.failure ?? error, upload, clear };
};
