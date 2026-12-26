/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentUploadLimitBytes } from '@fakefour/job-contract';

/**
 * What the message board's pictures share between the server and the browser
 * (ADR-0039): how a message's text runs round one, how many a message holds,
 * and what a member is told.
 */

/**
 * How the text of a message runs round a picture:
 *
 * - `left`: the picture sits at the left, and the text runs down its right.
 * - `right`: the picture sits at the right, and the text runs down its left.
 * - `none`: the picture has a line of its own, with text above and below it.
 */
export const BOARD_PICTURE_WRAPS = ['left', 'right', 'none'] as const;

export type BoardPictureWrap = (typeof BOARD_PICTURE_WRAPS)[number];

/** The wrap a string names, or `none` for anything else. */
export const toBoardPictureWrap = (value: unknown): BoardPictureWrap =>
  BOARD_PICTURE_WRAPS.find((wrap) => wrap === value) ?? 'none';

/** How many pictures one message holds. */
export const BOARD_PICTURES_PER_MESSAGE = 4;

/**
 * How many pictures a member has uploaded and not posted are kept. Adding one
 * past it deletes the oldest, so a picture taken out of a message before it
 * was posted goes in time without being asked about.
 */
export const BOARD_PICTURES_WAITING_MAX = 12;

/** The longest description of a picture that is kept. */
export const BOARD_PICTURE_ALT_MAX = 300;

/** How often the picture dialog asks where a picture's re-encode stands. It takes seconds. */
export const BOARD_PICTURE_POLL_MS = 1_000;

const MEGABYTES = attachmentUploadLimitBytes('IMAGE') / (1024 * 1024);

export const BOARD_PICTURE_LIMIT_NOTE = `JPEG, PNG, WebP, GIF or AVIF, up to ${MEGABYTES} MB.`;
export const BOARD_PICTURE_TYPE_MESSAGE =
  'That file is not a picture we can use. Try a JPEG or a PNG.';
export const BOARD_PICTURE_SIZE_MESSAGE = `A picture can be up to ${MEGABYTES} MB.`;
export const BOARD_PICTURE_GONE_MESSAGE =
  'A picture in this message is no longer waiting. Add it again.';
export const BOARD_PICTURES_FULL_MESSAGE = `A message can hold ${BOARD_PICTURES_PER_MESSAGE} pictures.`;
