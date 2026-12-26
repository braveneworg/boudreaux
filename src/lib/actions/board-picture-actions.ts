/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { after } from 'next/server';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardPictureService } from '@/lib/services/board-picture-service';
import type { BoardActionResult } from '@/lib/types/domain/board';
import type { AttachmentUploadTarget } from '@/lib/types/domain/board-attachment';
import {
  confirmBoardPictureSchema,
  requestBoardUploadSchema,
} from '@/lib/validation/board-attachment-schema';

import { runBoardAction } from './board-action-helpers';

/**
 * Server Actions for the pictures a member puts in a message (ADR-0039).
 * Each crosses the action gate as `'signed-in'`; who may take part is a
 * board rule, which the picture service applies. The upload is the three
 * steps an attachment's is: ask for an address, `PUT` the file there from
 * the browser, confirm it.
 *
 * Neither signals the open boards: a picture is its author's alone until it
 * is posted.
 */

const REQUEST_FAILED = 'We could not start that upload. Please try again.';
const CONFIRM_FAILED = 'We could not add that picture. Please try again.';

/** Ask for somewhere to upload one picture, counted against the member's day. */
export const requestBoardPictureAction = async (
  input: unknown
): Promise<BoardActionResult<AttachmentUploadTarget>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: requestBoardUploadSchema, input, fallback: REQUEST_FAILED, signalsChange: false },
    (viewer, data) => BoardPictureService.requestUpload(viewer, data)
  );
};

/**
 * Confirm a picture's upload. Its re-encode runs once this response has been
 * sent, and only for the confirm that started it.
 */
export const confirmBoardPictureAction = async (
  input: unknown
): Promise<BoardActionResult<{ pictureId: string }>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: confirmBoardPictureSchema, input, fallback: CONFIRM_FAILED, signalsChange: false },
    async (viewer, { uploadKey }) => {
      const { pictureId, reencodeStarted } = await BoardPictureService.confirmUpload(
        viewer,
        uploadKey
      );
      if (reencodeStarted) {
        after(() => BoardPictureService.runReencode(pictureId));
      }

      return { pictureId };
    }
  );
};
