/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SWEARING } from '../src/lib/language-filter/allowed-words';
import { findBlockedWord } from '../src/lib/language-filter/language-filter';
import { wholeWords } from '../src/lib/language-filter/word-patterns';
import { SLUR, SWEAR_WORD } from '../src/test-utils/blocked-words';

const ROOTS = ['src', 'scripts', 'e2e', 'packages', 'docs'];
const FILTER_DIRECTORY = join('src', 'lib', 'language-filter');
/** Naming one of these is how a file says that it deals in blocked words. */
const DEALS_IN_BLOCKED_WORDS =
  /language-filter|encoded-text|test-utils\/blocked-words|BoardLanguageError|blockedLanguage/;

const files = ROOTS.flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(?:tsx?|mjs|css|md)$/.test(name) && !name.includes('node_modules'))
    .map((name) => join(root, name))
).map((path) => ({ path, text: readFileSync(path, 'utf8') }));

const filterFiles = files.filter(
  ({ path, text }) => path.startsWith(FILTER_DIRECTORY) || DEALS_IN_BLOCKED_WORDS.test(text)
);

const swearing = wholeWords(SWEARING);

/** The numbers of the lines that say what a test looks for. Never the words themselves. */
const linesWhere = (text: string, isPlain: (line: string) => boolean): number[] =>
  text.split('\n').flatMap((line, index) => (isPlain(line) ? [index + 1] : []));

/** Two letters at least: "45s" is a time, or a record. */
const saysSwearing = (line: string): boolean =>
  [...line.toLowerCase().matchAll(swearing)].some(([word]) => /\p{L}.*\p{L}/u.test(word));

describe('the words of the language filter, in the source', () => {
  it('are looked for in the files that deal in them', () => {
    expect(filterFiles.length).toBeGreaterThan(10);
  });

  it('are found when one is left in plain text', () => {
    const line = `// ${SLUR}`;

    expect(linesWhere(`ok\n${line}`, (text) => findBlockedWord(text) !== null)).toEqual([2]);
  });

  it('are found when it is swearing', () => {
    expect(linesWhere(`ok\n// ${SWEAR_WORD}`, saysSwearing)).toEqual([2]);
  });

  it.each(filterFiles.map(({ path, text }) => [path, text] as const))(
    'are encoded in %s',
    (_path, text) => {
      expect(linesWhere(text, (line) => findBlockedWord(line) !== null)).toEqual([]);
    }
  );

  it('hold no swearing in plain text in any source or document', { timeout: 30_000 }, () => {
    const plain = files.flatMap(({ path, text }) =>
      linesWhere(text, saysSwearing).map((line) => `${path}:${line}`)
    );

    expect(plain).toEqual([]);
  });
});
