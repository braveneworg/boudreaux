/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { isBoardUserEmail } from '@/lib/board/board-user-key';
import { BOARD_PICTURE_ALT_MAX, BOARD_PICTURE_WRAPS } from '@/lib/constants/board-pictures';
import { isHttpsUrl } from '@/lib/utils/is-https-url';

import { emailAddress } from './email-address';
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

/** What is wrong with an email or a username as typed, in the words its field shows; none when nothing is. */
const emailOrUsernameFaults = (value: string): string[] => {
  if (isBoardUserEmail(value)) {
    return emailAddress.safeParse(value).success ? [] : ['Enter a full email address.'];
  }
  if (value.length < 2) {
    return ['A username has at least two characters.'];
  }

  return username.safeParse(value).error?.issues.map(({ message }) => message) ?? [];
};

/**
 * How the admin names the user they make a moderator: by their email or by
 * their username, in one field. A leading `@` is a pasted username's and
 * is dropped. What still holds an `@` is an email, and must be a full one;
 * anything else is a username, as {@link boardUsernameFormSchema} reads it.
 */
export const boardModeratorFormSchema = z.object({
  emailOrUsername: z
    .string()
    .trim()
    .transform((value) => value.replace(/^@/, '').trim())
    .pipe(
      z
        .string()
        .min(1, 'Enter an email or a username.')
        .superRefine((value, context) => {
          emailOrUsernameFaults(value).forEach((message) =>
            context.addIssue({ code: 'custom', message })
          );
        })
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
export type BoardModeratorFormInput = z.input<typeof boardModeratorFormSchema>;
export type BoardModeratorFormValues = z.output<typeof boardModeratorFormSchema>;
export type BoardPictureFormValues = z.infer<typeof boardPictureFormSchema>;
export type BoardLinkFormValues = z.infer<typeof boardLinkFormSchema>;
