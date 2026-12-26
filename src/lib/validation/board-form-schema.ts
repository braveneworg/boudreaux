/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { BOARD_PICTURE_ALT_MAX, BOARD_PICTURE_WRAPS } from '@/lib/constants/board-pictures';
import { isHttpsUrl } from '@/lib/utils/is-https-url';

import { objectId, username } from './primitives';

/**
 * What the message board's small forms take (ADR-0032), as the reader types
 * it. The Server Actions they call validate again, with their own schemas.
 */

/**
 * A username as a form takes it: often pasted from a message, where it
 * carries its `@`, with space around it. Both are forgiven.
 */
export const boardUsernameFormSchema = z.object({
  username: z
    .string()
    .trim()
    .transform((value) => value.replace(/^@/, '').trim())
    .pipe(
      z
        .string()
        .min(1, 'Enter a username.')
        .min(2, 'A username has at least two characters.')
        .pipe(username)
    ),
});

/** The address the editor's link dialog takes: a full https one, the only kind a message keeps. */
export const boardLinkFormSchema = z.object({
  url: z.string().trim().refine(isHttpsUrl, 'Enter a full address that starts with https://'),
});

/** What the picture dialog asks beside the picture itself (ADR-0039). */
export const boardPictureFormSchema = z.object({
  alt: z.string().trim().max(BOARD_PICTURE_ALT_MAX),
  wrap: z.enum(BOARD_PICTURE_WRAPS),
  song: z.object({ id: objectId, title: z.string() }).nullable(),
});

export type BoardUsernameFormInput = z.input<typeof boardUsernameFormSchema>;
export type BoardUsernameFormValues = z.output<typeof boardUsernameFormSchema>;
export type BoardPictureFormValues = z.infer<typeof boardPictureFormSchema>;
export type BoardLinkFormValues = z.infer<typeof boardLinkFormSchema>;
