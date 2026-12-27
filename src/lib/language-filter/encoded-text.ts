/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The language filter's lists, and the specs that prove them, are kept in
 * base64, so that nobody meets their words by reading the source or what a
 * browser is sent. That hides them from view and from nothing else: anyone
 * can decode them.
 *
 * To add an entry, encode it with `printf %s 'the entry' | base64`. To read
 * one, use `echo 'the entry' | base64 --decode`. `scripts/check-blocked-words-encoded.spec.ts`
 * fails on one that is left as it is.
 */

/** The text an entry stands for. Throws on most text that is not base64, though not on all. */
export const decodeText = (encoded: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0)));

/** The texts a list of entries stands for, in order. */
export const decodeTexts = (encoded: readonly string[]): string[] => encoded.map(decodeText);

/**
 * The pattern sources a list of entries stands for, with each part they name
 * put in its place.
 *
 * @param encoded - Entries whose text may hold names such as `<GROUPS>`.
 * @param parts - What each name stands for. Throws on a name that is missing.
 */
export const decodePatterns = (
  encoded: readonly string[],
  parts: Readonly<Record<string, string>>
): string[] => {
  const known = new Map(Object.entries(parts));

  return decodeTexts(encoded).map((source) =>
    source.replace(/<([A-Z_]+)>/g, (_match, name: string) => {
      const part = known.get(name);
      if (part === undefined) {
        throw new Error(`No such part of a pattern: ${name}`);
      }

      return part;
    })
  );
};
