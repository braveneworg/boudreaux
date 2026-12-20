/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, queriesThroughPrisma, repositorySources } from '@/test-utils/repository-sources';

import { creditOrderBy, orderedCredits } from './credit-order';

// A relation filter (`some` / `none` / `every`) is not a load and needs no
// order; a bare identifier is allowed only when this file declares it as
// `orderedCredits(...)`; anything else after `artistReleases:` loads credit
// rows unordered.
const CREDIT_LOAD =
  /artistReleases:\s*(orderedCredits\(|\{\s*(?:some|none|every)\b|[A-Za-z_$][\w$]*\b|.)/g;
const ORDERED_CONST = /const\s+([A-Za-z_$][\w$]*)\s*=\s*orderedCredits\(/g;

const unorderedLoads = (source: string): number[] => {
  const ordered = new Set([...source.matchAll(ORDERED_CONST)].map(([, name]) => name));
  return [...source.matchAll(CREDIT_LOAD)]
    .filter(([, next]) => {
      if (next === 'orderedCredits(' || /^\{\s*(?:some|none|every)\b/.test(next)) return false;
      return !ordered.has(next);
    })
    .map((match) => lineOf(source, match.index));
};

// On Mongoose a release's credits are an `artistRelease` find by
// `releaseId`; its chain, up to `.lean(`, must sort by `creditSort`. An
// artist's own joins (a find by `artistId`) carry no credit order.
const RELEASE_CREDIT_READ =
  /dataModel\('artistRelease'\)\s*\.find\(\s*\{\s*releaseId\b[^;]*?\.lean\(/g;

const unsortedCreditReads = (source: string): number[] =>
  [...source.matchAll(RELEASE_CREDIT_READ)]
    .filter(([read]) => !read.includes('.sort(creditSort)'))
    .map((match) => lineOf(source, match.index));

/** The credit loads of a source that skip the credit order, by the client it queries through. */
const creditLoadsOutOfOrder = (source: string): number[] =>
  (queriesThroughPrisma(source) ? unorderedLoads : unsortedCreditReads)(source);

describe('orderedCredits', () => {
  it('flags a load that is not built from orderedCredits', () => {
    expect(
      unorderedLoads(
        [
          'const credits = orderedCredits({ select: { artistId: true } });',
          'a: { artistReleases: credits }',
          'b: { artistReleases: orderedCredits({ include: { artist: true } }) }',
          'c: { artistReleases: { some: { artistId } } }',
          'd: { artistReleases: {\n  some: { artistId } } }',
          'e: { artistReleases: { include: { artist: true } } }',
          'f: { artistReleases: true }',
          'g: { artistReleases: other }',
        ].join('\n')
      )
    ).toEqual([7, 8, 9]);
  });

  it("flags a Mongoose read of a release's credits that does not sort by creditSort", () => {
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

  it('adds the credit order to any projection', () => {
    expect(orderedCredits({ select: { artistId: true } })).toEqual({
      select: { artistId: true },
      orderBy: creditOrderBy,
    });
  });

  it('is the only way a repository loads artistReleases', () => {
    const unordered = repositorySources().flatMap(({ path, source }) =>
      creditLoadsOutOfOrder(source).map((line) => `${path}:${line}`)
    );

    expect(unordered).toEqual([]);
  });
});
