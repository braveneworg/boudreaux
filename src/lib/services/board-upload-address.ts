/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { randomUUID } from 'node:crypto';

import { attachmentUploadPrefix, bareContentType } from '@fakefour/job-contract';

import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { AttachmentUploadTarget } from '@/lib/types/domain/board-attachment';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';
import type { RequestBoardUploadInput } from '@/lib/validation/board-attachment-schema';

import { BoardRuleError } from './board-rules';

/**
 * What every upload to the board shares, a picture's (ADR-0039) as much as a
 * video or audio file's (ADR-0034): that uploads are set up, the agreement
 * accepted first, the day's allowance, and the address itself.
 */

const NOT_SET_UP_MESSAGE = 'Attaching is not set up yet.';
const AGREEMENT_MESSAGE = 'Accept the upload agreement to attach a file.';
const DAILY_LIMIT_MESSAGE = 'You have added a lot of files today. Try again tomorrow.';

/** Refuse everyone while the board has nowhere to put an upload. */
export const assertUploadsSetUp = (): void => {
  if (!attachmentsAvailable()) {
    throw new BoardRuleError('INVALID_INPUT', NOT_SET_UP_MESSAGE);
  }
};

/**
 * Whether this request accepts the upload agreement for the member, which is
 * then to be recorded. It need not once they accepted the current wording.
 *
 * @throws BoardRuleError for a member who has not accepted it, here or before.
 */
export const acceptsUploadAgreement = async (
  holderId: string,
  acceptAgreement: boolean
): Promise<boolean> => {
  const accepted = await UserRepository.findUploadAgreementVersion(holderId);
  if (accepted === UPLOAD_AGREEMENT_VERSION) {
    return false;
  }

  if (!acceptAgreement) {
    throw new BoardRuleError('INVALID_INPUT', AGREEMENT_MESSAGE);
  }

  return true;
};

/**
 * Answer somewhere to upload one file: a presigned URL with the declared
 * length and type signed in, and the key it is for. Each address is counted
 * against the member's day, which is what bounds what an account costs in
 * re-encodes. Ask for one last, once nothing else can refuse the request, so
 * a refused request costs nothing.
 *
 * @param acceptsAgreement - Whether to record that they accept the agreement.
 * @throws BoardRuleError `LIMIT_EXCEEDED` for a member past the day's uploads.
 */
export const issueUploadAddress = async (
  holderId: string,
  { contentType, fileSize }: RequestBoardUploadInput,
  acceptsAgreement: boolean,
  now: Date
): Promise<AttachmentUploadTarget> => {
  if (!(await allowAttachmentUpload(holderId))) {
    throw new BoardRuleError('LIMIT_EXCEEDED', DAILY_LIMIT_MESSAGE);
  }

  if (acceptsAgreement) {
    await UserRepository.acceptUploadAgreement(holderId, UPLOAD_AGREEMENT_VERSION, now);
  }

  const uploadKey = `${attachmentUploadPrefix(holderId)}${randomUUID()}`;
  const uploadUrl = await attachmentStore.presignUpload({
    key: uploadKey,
    contentType: bareContentType(contentType),
    contentLength: fileSize,
  });

  return { uploadUrl, uploadKey };
};
