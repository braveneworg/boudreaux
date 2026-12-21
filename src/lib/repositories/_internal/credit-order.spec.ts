/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, repositorySources } from '@/test-utils/repository-sources';

// A release's credits are an `artistRelease` find by `releaseId`; its chain,
// up to `.lean(`, must sort by `creditSort`. An artist's own joins (a find by
// `artistId`) carry no credit order.
const RELEASE_CREDIT_READ =
  /dataModel\('artistRelease'\)\s*\.find\(\s*\{\s*releaseId\b[^;]*?\.lean\(/g;

const unsortedCreditReads = (source: string): number[] =>
  [...source.matchAll(RELEASE_CREDIT_READ)]
    .filter(([read]) => !read.includes('.sort(creditSort)'))
    .map((match) => lineOf(source, match.index));

describe('creditSort', () => {
  it("flags a read of a release's credits that does not sort by creditSort", () => {
    expect(
      unsortedCreditReads(
        [
          "a = dataModel('artistRelease').find({ releaseId }).sort(creditSort).lean();",
          "b = dataModel('artistRelease')",
          '  .find({ releaseId: { $in: ids } }, fields)',
          '  .sort(creditSort)',
          '  .session(session)',
          '  .lean();',
          "c = dataModel('artistRelease').find({ artistId }).lean();",
          "d = dataModel('artistRelease').find({ releaseId }).lean();",
          "e = dataModel('artistRelease').find({ releaseId }).sort({ _id: 1 }).lean();",
        ].join('\n')
      )
    ).toEqual([8, 9]);
  });

  it('is the only order a repository reads a release’s credits in', () => {
    const unordered = repositorySources().flatMap(({ path, source }) =>
      unsortedCreditReads(source).map((line) => `${path}:${line}`)
    );

    expect(unordered).toEqual([]);
  });
});
