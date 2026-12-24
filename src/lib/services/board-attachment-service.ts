/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { randomUUID } from 'node:crypto';

import { attachmentUploadPrefix, bareContentType } from '@fakefour/job-contract';

import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type {
  AttachmentUploadTarget,
  BoardAttachmentRecord,
  BoardDraftCreate,
  BoardDraftState,
  BoardUploadConfirm,
} from '@/lib/types/domain/board-attachment';
import { plainFileName } from '@/lib/utils/plain-file-name';
import type {
  ConfirmBoardUploadInput,
  RequestBoardUploadInput,
} from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import {
  discardBoardDraft,
  discardUnlessHolderCanAttach,
  heldBoardDraft,
  isBoardDraftInFlight,
  postableBoardDraft,
} from './board-attachment-draft';
import {
  acceptedKindOf,
  allowedUploadRequest,
  assertMayAttach,
  deleteUploadUnlessDrafted,
  draftAlreadyMadeFrom,
  draftRefusal,
  spendDailyUpload,
} from './board-attachment-uploads';
import { boardDraftViewOf } from './board-attachment-views';
import { boardReencodeJob } from './board-reencode-job';
import { BoardRuleError } from './board-rules';

const WRONG_KEY_MESSAGE = 'That upload is not yours.';
const NOT_UPLOADED_MESSAGE = 'That upload did not arrive. Try the file again.';
const NOT_FOUND_MESSAGE = 'Attachment not found.';
const STILL_PROCESSING_MESSAGE =
  'This attachment is still processing. Remove it once it has finished.';

/**
 * A member's draft attachment: the one video or audio file they uploaded
 * and have not posted with a message (ADR-0034). This module owns it from
 * the moment an upload address is asked for until a message claims it or it
 * is discarded, and this class is the module's whole interface: the
 * repository, the file store and the job runner sit behind it. It is
 * uploaded straight to the private bucket and re-encoded before it can be
 * posted, by the pipeline a submission's attachments use. Messages here are
 * written for the member and shown as is.
 */
export class BoardAttachmentService {
  /**
   * Answer somewhere to upload one file: a presigned URL with the declared
   * length and type signed in, and the key it is for. A member who has not
   * accepted the upload agreement accepts it with the request. Each address
   * issued is counted against the member's day; a refused request is not.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async requestUpload(
    viewer: BoardViewer,
    input: RequestBoardUploadInput,
    now: Date = new Date()
  ): Promise<AttachmentUploadTarget> {
    const { acceptsAgreement } = await allowedUploadRequest(viewer, input);
    await spendDailyUpload(viewer.id);
    if (acceptsAgreement) {
      await UserRepository.acceptUploadAgreement(viewer.id, UPLOAD_AGREEMENT_VERSION, now);
    }

    const uploadKey = `${attachmentUploadPrefix(viewer.id)}${randomUUID()}`;
    const uploadUrl = await attachmentStore.presignUpload({
      key: uploadKey,
      contentType: bareContentType(input.contentType),
      contentLength: input.fileSize,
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
      throw draftRefusal(WRONG_KEY_MESSAGE);
    }

    const upload = await attachmentStore.headUpload(uploadKey);
    if (!upload) {
      throw draftRefusal(NOT_UPLOADED_MESSAGE);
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

  /**
   * The draft a member may post with a message: the one they hold, once it
   * is re-encoded. Only a message that starts a thread carries one. The
   * write that stores the message claims the draft; this is the read before
   * it.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static postable(
    viewer: BoardViewer,
    attachmentId: string,
    parentId: string | null
  ): Promise<BoardAttachmentRecord> {
    return postableBoardDraft(viewer, attachmentId, parentId);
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
    const draft = await heldBoardDraft(viewerId, attachmentId);
    if (draft === null) {
      throw new BoardRuleError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }

    if (isBoardDraftInFlight(draft)) {
      throw draftRefusal(STILL_PROCESSING_MESSAGE);
    }

    if (!(await discardBoardDraft(draft))) {
      throw new BoardRuleError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
  }

  /**
   * Discard the draft of a holder who can no longer attach, and so can no
   * longer post it. Whatever changes a member so that they may have lost
   * that calls this once its own write holds: taking their leave to attach
   * back, removing them from the board, returning a moderator to a plain
   * member. The module decides from the member as stored now, by the rule
   * the viewer's `attaches` is derived from, so a member who can still
   * attach keeps their draft.
   *
   * A draft whose re-encode is in flight is left, since its files are still
   * being written and would outlive it; it cannot be posted either, and the
   * module discards it when the re-encode settles, unless its holder can
   * attach again by then. A draft a message claimed in the meantime is that
   * message's attachment now, and keeps its files. Never throws: it follows
   * a write that already holds.
   */
  static async discardIfHolderCannotAttach(holderId: string): Promise<void> {
    await boardAttachmentCleanup(async () => {
      const draft = await BoardAttachmentRepository.findDraftOf(holderId);
      if (draft !== null && !isBoardDraftInFlight(draft)) {
        await discardUnlessHolderCanAttach(draft);
      }
    }, 'discarding the draft of a member who can no longer attach');
  }
}
