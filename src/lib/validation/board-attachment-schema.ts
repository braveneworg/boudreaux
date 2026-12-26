/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentUploadKey, REENCODE_PROGRESS_STAGES } from '@fakefour/job-contract';
import { z } from 'zod';

import { objectId } from './primitives';

/**
 * Wire schemas for attaching video and audio to a board message (ADR-0034).
 * They bound what arrives; which types and sizes are accepted, and who may
 * attach, belong to the attachment service.
 */

/** The longest file name kept for an attachment. */
export const ATTACHMENT_FILE_NAME_MAX = 200;

/** What the composer sends to ask for somewhere to upload one file. */
export const requestBoardUploadSchema = z.object({
  contentType: z.string().trim().min(1).max(100),
  fileSize: z.number().int().positive(),
  /** Whether the member accepts the upload agreement with this upload. */
  acceptAgreement: z.boolean(),
});

export type RequestBoardUploadInput = z.infer<typeof requestBoardUploadSchema>;

/** What the composer sends once the browser has uploaded the file. */
export const confirmBoardUploadSchema = z.object({
  uploadKey: attachmentUploadKey,
  fileName: z.string().trim().min(1, 'A file needs a name').max(ATTACHMENT_FILE_NAME_MAX),
});

export type ConfirmBoardUploadInput = z.infer<typeof confirmBoardUploadSchema>;

/** What the picture dialog sends once the browser has uploaded a picture. */
export const confirmBoardPictureSchema = z.object({ uploadKey: attachmentUploadKey });

export type ConfirmBoardPictureInput = z.infer<typeof confirmBoardPictureSchema>;

/** What the composer sends to remove the member's draft. */
export const removeBoardDraftSchema = z.object({ attachmentId: objectId });

/** A stored re-encode checkpoint: the posted one plus the server's stamp. */
export const attachmentProgressSchema = z.object({
  stage: z.enum(REENCODE_PROGRESS_STAGES),
  percent: z.number().int().min(0).max(100).optional(),
  at: z.string(),
});
