/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { randomUUID } from 'node:crypto';

import { attachmentUploadPrefix, bareContentType } from '@fakefour/job-contract';

import { boardAttachmentKindOrRefusal } from '@/lib/board/board-attachment-rules';
import { attachmentFileKeys, attachmentStateOf } from '@/lib/community/attachment-state';
import type { BoardAttachmentKind } from '@/lib/constants/board-attachments';
import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type {
  BoardDraftCreate,
  BoardDraftState,
  BoardUploadConfirm,
  AttachmentUploadTarget,
} from '@/lib/types/domain/board-attachment';
import { plainFileName } from '@/lib/utils/plain-file-name';
import type {
  ConfirmBoardUploadInput,
  RequestBoardUploadInput,
} from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { MAY_NOT_ATTACH_MESSAGE } from './board-attachment-posting';
import {
  deleteUploadUnlessDrafted,
  DRAFT_TAKEN_MESSAGE,
  draftAlreadyMadeFrom,
} from './board-attachment-uploads';
import { boardDraftViewOf } from './board-attachment-views';
import { boardReencodeJob } from './board-reencode-job';
import { assertCanTakePart, BoardRuleError } from './board-rules';

const NOT_SET_UP_MESSAGE = 'Attaching is not set up yet.';
const AGREEMENT_MESSAGE = 'Accept the upload agreement to attach a file.';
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

/** The kind an upload of this type and size is accepted as. Throws the rule it breaks. */
const acceptedKindOf = (contentType: string, bytes: number): BoardAttachmentKind => {
  const accepted = boardAttachmentKindOrRefusal(contentType, bytes);
  if ('refusal' in accepted) {
    throw refusal(accepted.refusal);
  }

  return accepted.kind;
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
  ): Promise<AttachmentUploadTarget> {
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
   * declared. An upload that is refused is deleted. Confirming one upload
   * twice answers the same draft, and starts its re-encode once.
   *
   * @returns The draft's id, and whether this confirm started its re-encode:
   *   the caller runs it only then. A draft found already made keeps the
   *   re-encode it has, finished or failed, so confirming again retries
   *   nothing.
   * @throws BoardRuleError naming the broken rule.
   */
  static async confirmUpload(
    viewer: BoardViewer,
    { uploadKey, fileName }: ConfirmBoardUploadInput,
    now: Date = new Date()
  ): Promise<BoardUploadConfirm> {
    assertMayAttach(viewer);

    if (!uploadKey.startsWith(attachmentUploadPrefix(viewer.id))) {
      throw refusal(WRONG_KEY_MESSAGE);
    }

    const upload = await attachmentStore.headUpload(uploadKey);
    if (!upload) {
      throw refusal(NOT_UPLOADED_MESSAGE);
    }

    let created: BoardDraftCreate;
    try {
      created = await BoardAttachmentRepository.createDraft(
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
    } catch (error) {
      await deleteUploadUnlessDrafted(viewer.id, uploadKey);
      throw error;
    }

    if (created.status === 'taken') {
      const attachmentId = await draftAlreadyMadeFrom(viewer.id, uploadKey);

      return { attachmentId, reencodeStarted: false };
    }

    // From here the upload is the draft's: a draft whose re-encode could not
    // be started reads as failed, and removing it deletes the upload.
    const { id: attachmentId } = created.attachment;
    const triggered = await jobRunner.trigger(boardReencodeJob, attachmentId);

    return { attachmentId, reencodeStarted: triggered.success && triggered.data.started };
  }

  /** Run an attachment's re-encode through the job runner. Never throws: it runs in `after()`. */
  static async runReencode(attachmentId: string): Promise<void> {
    await jobRunner.run(boardReencodeJob, attachmentId, undefined);
  }

  /**
   * Remove the member's draft and its files. Refused while its re-encode is
   * in flight. A member who may no longer attach can still clear theirs. A
   * draft a message claimed while this ran is that message's attachment now:
   * it is not found, and its files stay.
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

    if (!(await BoardAttachmentRepository.removeDraft(attachmentId))) {
      throw new BoardRuleError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }

    await boardAttachmentCleanup(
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
