/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The `@` or `#` someone may start a username or a tag with. */
const LEADING_SIGIL = /^[@#]+/;

/** What someone typed into one of the board's searches, as it is searched for: without that sigil. */
export const boardSearchText = (typed: string): string =>
  typed.trim().replace(LEADING_SIGIL, '').trim();
