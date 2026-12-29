/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentUploadLimitBytes } from '@fakefour/job-contract';

/**
 * What the message board's attachments share between the server and the
 * browser (ADR-0034): who may attach, and what happens to what they attach.
 */

/**
 * How a signed-in user attaches video and audio to a message:
 *
 * - `never`: they may not. Any member a moderator has not let attach.
 * - `held`: they may, and a message of theirs that carries an attachment is
 *   held until a moderator approves it. A member a moderator let attach.
 * - `freely`: they may, and it is public at once. A moderator, an admin, and
 *   a member a moderator exempted from approval.
 */
export const BOARD_ATTACHES = ['never', 'held', 'freely'] as const;

export type BoardAttaches = (typeof BOARD_ATTACHES)[number];

/** What a message can carry: video or audio, never a picture. */
export const BOARD_ATTACHMENT_KINDS = ['AUDIO', 'VIDEO'] as const;

export type BoardAttachmentKind = (typeof BOARD_ATTACHMENT_KINDS)[number];

/** What a member is told about a file that is neither video nor audio. */
export const BOARD_ATTACHMENT_TYPE_MESSAGE =
  'That kind of file is not accepted. Attach a video or an audio file.';

/**
 * How often the composer asks where a processing draft stands. A re-encode
 * takes seconds for audio and up to minutes for video, and only its
 * author is waiting on it.
 */
export const BOARD_DRAFT_POLL_MS = 3_000;

const BYTES_PER_MEGABYTE = 1024 * 1024;

const megabytesOf = (kind: BoardAttachmentKind): number =>
  attachmentUploadLimitBytes(kind) / BYTES_PER_MEGABYTE;

/** What a member is told a kind's upload limit is. */
export const attachmentLimitMessage = (kind: BoardAttachmentKind): string =>
  kind === 'AUDIO'
    ? `An audio file can be up to ${megabytesOf(kind)} MB.`
    : `A video can be up to ${megabytesOf(kind)} MB.`;

/** Both upload limits in one short line, said beside the button that attaches or by it. */
export const ATTACHMENT_LIMITS_NOTE = `Video up to ${megabytesOf('VIDEO')} MB. Audio up to ${megabytesOf('AUDIO')} MB.`;

/**
 * The version of {@link UPLOAD_AGREEMENT_WORDING}. Any change to the wording
 * is a new version, and every user is asked to accept it again.
 */
export const UPLOAD_AGREEMENT_VERSION = 1;

/** The upload agreement a member accepts before their first file. */
export const UPLOAD_AGREEMENT_WORDING =
  "I won't post anything that harms this community: no hate speech, harassment or threats. Everything I post is my own, or I have the explicit permission of everyone who owns it to share it here.";
