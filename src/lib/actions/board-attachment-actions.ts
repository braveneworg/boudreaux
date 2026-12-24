/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { after } from 'next/server';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardAttachmentService } from '@/lib/services/board-attachment-service';
import { BoardRuleError } from '@/lib/services/board-rules';
import type { BoardActionResult } from '@/lib/types/domain/board';
import type { AttachmentUploadTarget } from '@/lib/types/domain/board-attachment';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';
import {
  confirmBoardUploadSchema,
  removeBoardDraftSchema,
  requestBoardUploadSchema,
} from '@/lib/validation/board-attachment-schema';

import { runBoardAction } from './board-action-helpers';

/**
 * Server Actions for a member's draft: the video or audio file they attach
 * to a message (ADR-0034). Each crosses the action gate as `'signed-in'`;
 * who may attach is a board rule, which the attachment service applies.
 *
 * An upload is three steps: ask for somewhere to put the file, `PUT` it there
 * from the browser, then confirm it. No file ever passes through the app.
 *
 * None signals the open boards: a draft is its author's alone until it is
 * posted with a message.
 */

const REQUEST_FAILED = 'We could not start that upload. Please try again.';
const CONFIRM_FAILED = 'We could not add that file. Please try again.';
const REMOVE_FAILED = 'We could not remove that attachment. Please try again.';
const DAILY_LIMIT_MESSAGE = 'You have added a lot of files today. Try again tomorrow.';

type DraftResult = BoardActionResult<{ attachmentId: string }>;

/**
 * Ask for somewhere to upload one file. The answer is a presigned URL that
 * accepts exactly the declared size and type. Every upload runs a re-encode,
 * so each is counted against the member's day, which a submission's uploads
 * share.
 */
export const requestBoardUploadAction = async (
  input: unknown
): Promise<BoardActionResult<AttachmentUploadTarget>> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: requestBoardUploadSchema, input, fallback: REQUEST_FAILED, signalsChange: false },
    async (viewer, data) => {
      if (!(await allowAttachmentUpload(viewer.id))) {
        throw new BoardRuleError('LIMIT_EXCEEDED', DAILY_LIMIT_MESSAGE);
      }

      return BoardAttachmentService.requestUpload(viewer, data);
    }
  );
};

/**
 * Confirm a finished upload: it becomes the member's draft, and its
 * re-encode runs once this response has been sent. A confirm sent twice
 * answers the same draft and runs nothing more.
 */
export const confirmBoardUploadAction = async (input: unknown): Promise<DraftResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: confirmBoardUploadSchema, input, fallback: CONFIRM_FAILED, signalsChange: false },
    async (viewer, data) => {
      const { attachmentId, reencodeStarted } = await BoardAttachmentService.confirmUpload(
        viewer,
        data
      );
      // Only the confirm that started the re-encode runs it. A run begins for
      // a draft in any state but a fresh `processing`, so one scheduled for a
      // draft that already has its copy would re-encode it again.
      if (reencodeStarted) {
        after(() => BoardAttachmentService.runReencode(attachmentId));
      }

      return { attachmentId };
    }
  );
};

/** Remove the member's draft and its files. */
export const removeBoardDraftAction = async (input: unknown): Promise<DraftResult> => {
  const gate = await gateAction('signed-in');
  if (!gate.success) return gate;

  return runBoardAction(
    gate.session,
    { schema: removeBoardDraftSchema, input, fallback: REMOVE_FAILED, signalsChange: false },
    async (viewer, { attachmentId }) => {
      await BoardAttachmentService.removeDraft(viewer, attachmentId);

      return { attachmentId };
    }
  );
};
