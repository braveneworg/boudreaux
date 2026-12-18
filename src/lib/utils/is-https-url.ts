/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether `value` is a well-formed absolute https URL with a host. Stricter
 * than `isHttpUrl`: the message board keeps a link only when it is encrypted.
 * Uses the URL parser, so `javascript:` and `data:` never pass. Safe on the
 * client and the server.
 *
 * @param value - The candidate URL string.
 * @returns `true` only for a parseable `https:` URL with a host.
 */
export const isHttpsUrl = (value: string): boolean => {
  try {
    const { protocol, host } = new URL(value.trim());
    return host.length > 0 && protocol === 'https:';
  } catch {
    return false;
  }
};
