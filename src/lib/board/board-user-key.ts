/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What names one user to the board's admin: their email or their username, each unique. */
export type BoardUserKey = { email: string } | { username: string };

/**
 * Whether what an admin typed is meant as an email. No username holds an
 * `@`, so the `@` alone tells the two apart; whether it is a full email is
 * the schema's to say.
 */
export const isBoardUserEmail = (typed: string): boolean => typed.includes('@');

/**
 * Name a user by what an admin typed, already trimmed and validated: by
 * their email when it holds an `@`, by their username when not. An email is
 * lower-cased, which is how sign-in stores it; a username is left as typed.
 */
export const boardUserKeyOf = (typed: string): BoardUserKey =>
  isBoardUserEmail(typed) ? { email: typed.toLowerCase() } : { username: typed };
