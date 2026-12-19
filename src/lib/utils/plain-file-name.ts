/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Path separators, control characters and direction overrides have no place in a shown name. */
const UNSAFE_NAME_CHARACTERS = /[/\\\p{Cc}\p{Cf}]/gu;

/** A file name fit to store and show: a plain name, never a path. */
export const plainFileName = (fileName: string): string =>
  fileName.replace(UNSAFE_NAME_CHARACTERS, '').trim() || 'file';
