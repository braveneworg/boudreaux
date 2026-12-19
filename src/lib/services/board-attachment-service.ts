/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  attachmentKindForType,
  attachmentUploadLimitBytes,
  attachmentUploadPrefix,
  bareContentType,
} from '@fakefour/job-contract';

import { attachmentFileKeys, attachmentStateOf } from '@/lib/community/attachment-state';
import { BOARD_ATTACHMENT_TYPE_MESSAGE } from '@/lib/constants/board-attachments';
import type { BoardAttachmentKind } from '@/lib/constants/board-attachments';
import { attachmentLimitMessage, UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/submissions';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardDraftState, BoardUploadTarget } from '@/lib/types/domain/board-attachment';
import { loggers } from '@/lib/utils/logger';
import { plainFileName } from '@/lib/utils/plain-file-name';
import type {
  ConfirmBoardUploadInput,
  RequestBoardUploadInput,
} from '@/lib/validation/board-attachment-schema';

import { boardDraftViewOf } from './board-attachment-views';
import { boardReencodeJob } from './board-reencode-job';
import { assertCanTakePart, BoardRuleError } from './board-rules';

const logger = loggers.board;

const MAY_NOT_ATTACH_MESSAGE = 'A moderator has to let you attach video and audio first.';
const NOT_SET_UP_MESSAGE = 'Attaching is not set up yet.';
const AGREEMENT_MESSAGE = 'Accept the upload agreement to attach a file.';
const DRAFT_TAKEN_MESSAGE = 'You already have an attachment waiting. Post it or remove it first.';
const WRONG_KEY_MESSAGE = 'That upload is not yours.';
const NOT_UPLOADED_MESSAGE = 'That upload did not arrive. Try the file again.';
const NOT_FOUND_MESSAGE = 'Attachment not found.';
const STILL_PROCESSING_MESSAGE =
  'This attachment is still processing. Remove it once it has finished.';

const refusal = (message: string): BoardRuleError => new BoardRuleError('INVALID_INPUT', message);

/** Refuse anyone who may not attach right now, and everyone while attaching is not set up. */
const assertMayAttach = (viewer: BoardViewer): void => {
  assertCanTakePart(viewer);

  if (viewer.attaches === 'never') {
    throw refusal(MAY_NOT_ATTACH_MESSAGE);
  }

  if (!attachmentsAvailable()) {
    throw refusal(NOT_SET_UP_MESSAGE);
  }
};

/**
 * The kind an upload of this type and size is accepted as. Throws the rule it
 * breaks: a type that is neither video nor audio, or a size past its kind's
 * limit.
 */
const acceptedKindOf = (contentType: string, bytes: number): BoardAttachmentKind => {
  const kind = attachmentKindForType(contentType);
  if (kind === null || kind === 'IMAGE') {
    throw refusal(BOARD_ATTACHMENT_TYPE_MESSAGE);
  }

  if (bytes > attachmentUploadLimitBytes(kind)) {
    throw refusal(attachmentLimitMessage(kind));
  }

  return kind;
};

/** A cleanup that must never fail the write it follows. */
const bestEffort = async (work: () => Promise<void>, what: string): Promise<void> => {
  try {
    await work();
  } catch (error) {
    logger.error(`[BoardAttachmentService] ${what} failed`, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/**
 * A member's draft: the one video or audio file they uploaded and have not
 * posted with a message (ADR-0034). It is uploaded straight to the private
 * bucket and re-encoded before it can be posted, by the pipeline a
 * submission's attachments use. Messages here are written for the member
 * and shown as is.
 */
export class BoardAttachmentService {
  /**
   * Answer somewhere to upload one file: a presigned URL with the declared
   * length and type signed in, and the key it is for. A member who has not
   * accepted the upload agreement accepts it with the request.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async requestUpload(
    viewer: BoardViewer,
    { contentType, fileSize, acceptAgreement }: RequestBoardUploadInput,
    now: Date = new Date()
  ): Promise<BoardUploadTarget> {
    assertMayAttach(viewer);
    acceptedKindOf(contentType, fileSize);

    // A courtesy before the upload; the rule itself is held when the row is made.
    if ((await BoardAttachmentRepository.findDraftOf(viewer.id)) !== null) {
      throw refusal(DRAFT_TAKEN_MESSAGE);
    }

    const accepted = await UserRepository.findUploadAgreementVersion(viewer.id);
    if (accepted !== UPLOAD_AGREEMENT_VERSION) {
      if (!acceptAgreement) {
        throw refusal(AGREEMENT_MESSAGE);
      }

      await UserRepository.acceptUploadAgreement(viewer.id, UPLOAD_AGREEMENT_VERSION, now);
    }

    const uploadKey = `${attachmentUploadPrefix(viewer.id)}${randomUUID()}`;
    const uploadUrl = await attachmentStore.presignUpload({
      key: uploadKey,
      contentType: bareContentType(contentType),
      contentLength: fileSize,
    });

    return { uploadUrl, uploadKey };
  }

  /**
   * Turn a finished upload into the member's draft and start its re-encode.
   * What the store holds decides the kind and the size, not what the browser
   * declared. An upload that is refused is deleted.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async confirmUpload(
    viewer: BoardViewer,
    { uploadKey, fileName }: ConfirmBoardUploadInput,
    now: Date = new Date()
  ): Promise<{ attachmentId: string }> {
    assertMayAttach(viewer);

    if (!uploadKey.startsWith(attachmentUploadPrefix(viewer.id))) {
      throw refusal(WRONG_KEY_MESSAGE);
    }

    const upload = await attachmentStore.headUpload(uploadKey);
    if (!upload) {
      throw refusal(NOT_UPLOADED_MESSAGE);
    }

    try {
      const created = await BoardAttachmentRepository.createDraft(
        {
          authorId: viewer.id,
          kind: acceptedKindOf(upload.contentType, upload.bytes),
          fileName: plainFileName(fileName),
          uploadKey,
          uploadBytes: upload.bytes,
          uploadType: bareContentType(upload.contentType),
        },
        now
      );
      if (created.status === 'taken') {
        throw refusal(DRAFT_TAKEN_MESSAGE);
      }

      const { id: attachmentId } = created.attachment;
      await jobRunner.trigger(boardReencodeJob, attachmentId);

      return { attachmentId };
    } catch (error) {
      // No attachment points at it, so nothing would ever delete it sooner
      // than the bucket's one-day expiry.
      await bestEffort(
        () => attachmentStore.deletePrivate([uploadKey]),
        'deleting a refused upload'
      );
      throw error;
    }
  }

  /** Run an attachment's re-encode through the job runner. Never throws: it runs in `after()`. */
  static async runReencode(attachmentId: string): Promise<void> {
    await jobRunner.run(boardReencodeJob, attachmentId, undefined);
  }

  /**
   * Remove the member's draft and its files. Refused while its re-encode is
   * in flight. A member who may no longer attach can still clear theirs.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async removeDraft({ id: viewerId }: BoardViewer, attachmentId: string): Promise<void> {
    const attachment = await BoardAttachmentRepository.findById(attachmentId);
    if (!attachment || attachment.authorId !== viewerId || attachment.messageId !== null) {
      throw new BoardRuleError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }

    if (attachmentStateOf(attachment).state === 'processing') {
      throw refusal(STILL_PROCESSING_MESSAGE);
    }

    await BoardAttachmentRepository.remove(attachmentId);
    await bestEffort(
      () =>
        attachmentStore.deletePrivate([...attachmentFileKeys(attachment), attachment.uploadKey]),
      'deleting a removed draft’s files'
    );
  }

  /** The member's draft as the composer shows it, and whether they accepted the agreement. */
  static async draft({ id: viewerId }: BoardViewer): Promise<BoardDraftState> {
    const [attachment, accepted] = await Promise.all([
      BoardAttachmentRepository.findDraftOf(viewerId),
      UserRepository.findUploadAgreementVersion(viewerId),
    ]);

    return {
      draft: attachment === null ? null : boardDraftViewOf(attachment),
      agreed: accepted === UPLOAD_AGREEMENT_VERSION,
    };
  }
}
