/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, repositorySources } from '@/test-utils/repository-sources';

// MongoDB compares text whatever its case only through a regular expression,
// and a value put in one unescaped is read as a pattern
// (docs/lessons/mongo/a-text-filter-is-a-regex.md). The filter kit's text
// helpers escape it. This spec is the seam: a `$regex` or a `RegExp` written
// by hand in any repository fails here, so a new search cannot bring the
// defect back. Only repositories may import Mongoose, so they are the whole
// of what there is to scan.

/** The module allowed to write these shapes: it is where the value is escaped. */
const FILTER_KIT = '/_internal/filter-kit.ts';

/** A `$regex`, or a `RegExp` built from a value. */
const HAND_WRITTEN_TEXT_FILTER = /\$regex\b|\bnew RegExp\(/g;

/** Each hand-written text filter in a source, as `line: text`. */
const handWritten = (source: string): string[] =>
  [...source.matchAll(HAND_WRITTEN_TEXT_FILTER)].map(
    (match) => `${lineOf(source, match.index)}: ${match[0]}`
  );

describe('the text filter seam', () => {
  it('flags a hand-written pattern, and nothing built from the kit', () => {
    expect(
      handWritten(
        [
          'a: { title: containsText(term) }',
          'b: { name: name }',
          'c: { username: equalsText(name) }',
          "d: { title: { $regex: term, $options: 'i' } }",
          "e: { title: new RegExp(term, 'i') }",
        ].join('\n')
      )
    ).toEqual(['4: $regex', '5: new RegExp(']);
  });

  it('scans the filter kit’s neighbours, so the scan is looking at the right tree', () => {
    const paths = repositorySources().map(({ path }) => path);

    expect(paths).toContain(FILTER_KIT);
    expect(paths).toContain('/video-repository.ts');
  });

  it('leaves no text filter written by hand in any repository', () => {
    const offenders = repositorySources()
      .filter(({ path }) => path !== FILTER_KIT)
      .flatMap(({ path, source }) => handWritten(source).map((hit) => `${path}:${hit}`));

    expect(offenders).toEqual([]);
  });
});
