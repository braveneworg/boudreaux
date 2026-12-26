/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, repositorySources } from '@/test-utils/repository-sources';

// "Every read and write of a draft is built from `boardDraftFilter`" is a
// rule each query would otherwise have to remember. This scans the
// repositories for one that spells "no message carries it", or "it was
// marked discarded", itself. What the fragment matches on MongoDB is its
// contract spec's to prove.

const FRAGMENT = '/_internal/board-draft-filter.ts';
// A picture has no message either until it is posted, by a definition of its own.
const PICTURE_FRAGMENT = '/_internal/board-picture-filter.ts';

// A clause that asks whether `messageId` is unset, or whether `discardedAt`
// is set or not: through the filter kit, or by hand as null, undefined,
// `$exists`, `$eq`, `$ne` or `$type`. The write that sets either is no such
// clause.
const DRAFT_SPELLED_OUT =
  /isUnset\(\s*'messageId'\s*\)|is(?:Unset|Present)\(\s*'discardedAt'\s*\)|\b(?:messageId|discardedAt):\s*(?:null\b|undefined\b|\{\s*\$(?:exists|eq|ne|type)\b)/g;

const draftsSpelledOut = (source: string): number[] =>
  [...source.matchAll(DRAFT_SPELLED_OUT)].map((match) => lineOf(source, match.index));

describe('boardDraftFilter, as the one definition of a draft', () => {
  it('flags a filter that asks for itself whether an attachment is a draft', () => {
    expect(
      draftsSpelledOut(
        [
          "a = find({ authorId, ...isUnset('messageId') });",
          'b = find({ _id: id, messageId: null });',
          'c = find({ messageId: { $exists: false } });',
          'd = find({ messageId: { $in: messageIds } });',
          'e = find({ ...boardDraftFilter.withId(id), authorId });',
          'f = updateOne(filter, { $set: { messageId } });',
          "g = find({ _id: id, ...isUnset('discardedAt') });",
          "h = deleteOne({ _id: id, ...isPresent('discardedAt') });",
          'i = find({ authorId, discardedAt: null });',
          'j = find({ discardedAt: { $ne: null } });',
          'k = updateOne(boardDraftFilter.withId(id), { $set: { discardedAt: now } });',
        ].join('\n')
      )
    ).toEqual([1, 2, 3, 7, 8, 9, 10]);
  });

  it('is the only repository source that asks it, with the pictures’ own beside it', () => {
    const spelling = repositorySources()
      .filter(({ source }) => draftsSpelledOut(source).length > 0)
      .map(({ path }) => path);

    expect(spelling.sort()).toEqual([FRAGMENT, PICTURE_FRAGMENT]);
  });
});
