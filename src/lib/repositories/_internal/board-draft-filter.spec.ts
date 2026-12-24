/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, repositorySources } from '@/test-utils/repository-sources';

// "Every read and write of a draft is built from `boardDraftFilter`" is a
// rule each query would otherwise have to remember. This scans the
// repositories for one that spells "no message carries it" itself. What the
// fragment matches on MongoDB is its contract spec's to prove.

const FRAGMENT = '/_internal/board-draft-filter.ts';

// A clause that asks whether `messageId` is unset: through the filter kit,
// or by hand as null, undefined, `$exists`, `$eq` or `$type`.
const DRAFT_SPELLED_OUT =
  /isUnset\(\s*'messageId'\s*\)|\bmessageId:\s*(?:null\b|undefined\b|\{\s*\$(?:exists|eq|type)\b)/g;

const draftsSpelledOut = (source: string): number[] =>
  [...source.matchAll(DRAFT_SPELLED_OUT)].map((match) => lineOf(source, match.index));

describe('boardDraftFilter, as the one definition of a draft', () => {
  it('flags a filter that asks for itself whether a message carries the attachment', () => {
    expect(
      draftsSpelledOut(
        [
          "a = find({ authorId, ...isUnset('messageId') });",
          'b = find({ _id: id, messageId: null });',
          'c = find({ messageId: { $exists: false } });',
          'd = find({ messageId: { $in: messageIds } });',
          'e = find({ ...boardDraftFilter.withId(id), authorId });',
          'f = updateOne(filter, { $set: { messageId } });',
        ].join('\n')
      )
    ).toEqual([1, 2, 3]);
  });

  it('is the only repository source that asks it', () => {
    const spelling = repositorySources()
      .filter(({ source }) => draftsSpelledOut(source).length > 0)
      .map(({ path }) => path);

    expect(spelling).toEqual([FRAGMENT]);
  });
});
