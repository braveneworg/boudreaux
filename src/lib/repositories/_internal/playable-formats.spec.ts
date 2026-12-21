/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { lineOf, queriesThroughPrisma, repositorySources } from '@/test-utils/repository-sources';

import { digitalFormatWhere } from './digital-format-where';
import { playableFormatFilter, playableFormats, playableFormatWhere } from './playable-formats';

/**
 * Reads that load EVERY format of a release, and why each may. Anything
 * else that loads `digitalFormats` must be built from `playableFormats`. A
 * new full load fails this spec until it is listed here with its reason —
 * the moment to ask whether the payload can reach a public surface.
 */
const NON_PUBLIC_FORMAT_LOADS: Readonly<Record<string, { count: number; reason: string }>> = {
  '/release-repository.ts': {
    count: 3,
    reason: 'admin detail, admin create/soft-delete/restore, and the S3 cleanup before a delete',
  },
  '/release-digital-format-repository.ts': {
    count: 2,
    reason:
      'the download dialog’s format names and the download gate’s formats, whose files go through the gate',
  },
  '/_internal/track-file-graph.ts': {
    count: 1,
    reason:
      'the playlist download route’s chosen format, whose downloads go through the download gate',
  },
  '/_internal/purchase-collection.ts': {
    count: 1,
    reason: "the signed-in buyer's own collection, whose downloads go through the download gate",
  },
};

// A relation filter (`some` / `none` / `every`) is not a load; a bare
// identifier is a load built from `playableFormats` only when the same file
// declares it so; anything else after `digitalFormats:` loads every format.
const FORMAT_LOAD =
  /digitalFormats:\s*(playableFormats\(|\{\s*(?:some|none|every)\b|[A-Za-z_$][\w$]*\b|.)/g;
const PLAYABLE_CONST = /const\s+([A-Za-z_$][\w$]*)\s*=\s*playableFormats\(/g;

const fullFormatLoads = (source: string): number[] => {
  const playable = new Set([...source.matchAll(PLAYABLE_CONST)].map(([, name]) => name));
  return [...source.matchAll(FORMAT_LOAD)]
    .filter(([, next]) => {
      if (next === 'playableFormats(' || /^\{\s*(?:some|none|every)\b/.test(next)) return false;
      return !playable.has(next);
    })
    .map((match) => lineOf(source, match.index));
};

// On Mongoose a release's formats are a `releaseDigitalFormat` find by
// `releaseId`; its filter must spread `playableFormatFilter`. A read of one
// chosen format by its own id (a featured row's) is not a release's formats.
const RELEASE_FORMAT_READ =
  /dataModel\('releaseDigitalFormat'\)\s*\.find\(\s*\{\s*releaseId\b[^)]*\)/g;

const unfilteredFormatReads = (source: string): number[] =>
  [...source.matchAll(RELEASE_FORMAT_READ)]
    .filter(([read]) => !read.includes('...playableFormatFilter'))
    .map((match) => lineOf(source, match.index));

/** The format loads of a source that are not limited to the playable one, by the client it queries through. */
const formatLoadsOfEveryFormat = (source: string): number[] =>
  (queriesThroughPrisma(source) ? fullFormatLoads : unfilteredFormatReads)(source);

describe('playableFormats', () => {
  it('limits any projection to the active playable format', () => {
    expect(playableFormats({ select: { id: true } })).toEqual({
      select: { id: true },
      where: playableFormatWhere,
    });
  });

  it('is the playable type AND not withdrawn', () => {
    expect(playableFormatWhere).toEqual({
      AND: [{ formatType: 'MP3_320KBPS' }, digitalFormatWhere.active],
    });
  });

  it('is, as a Mongo filter, the playable type with no withdrawal date', () => {
    expect(playableFormatFilter).toEqual({ formatType: 'MP3_320KBPS', deletedAt: null });
  });

  it('flags a load that is not built from playableFormats', () => {
    expect(
      fullFormatLoads(
        [
          'const formats = playableFormats({ select: { id: true } });',
          'a: { digitalFormats: formats }',
          'b: { digitalFormats: playableFormats({ include: { files: true } }) }',
          'c: { digitalFormats: { some: { formatType } } }',
          'd: { digitalFormats: {\n  none: {} } }',
          'e: { digitalFormats: { include: { files: true } } }',
          'f: { digitalFormats: true }',
          'g: { digitalFormats: other }',
        ].join('\n')
      )
    ).toEqual([7, 8, 9]);
  });

  it("flags a Mongoose read of a release's formats that does not spread playableFormatFilter", () => {
    expect(
      unfilteredFormatReads(
        [
          "a = dataModel('releaseDigitalFormat').find({ releaseId, ...playableFormatFilter }).lean();",
          "b = dataModel('releaseDigitalFormat')",
          '  .find({ releaseId: { $in: ids }, ...playableFormatFilter }, { _id: 1 })',
          '  .lean();',
          "c = dataModel('releaseDigitalFormat').find({ _id: { $in: ids } }).lean();",
          "d = dataModel('releaseDigitalFormat').find({ releaseId }).lean();",
          "e = dataModel('releaseDigitalFormat').find({ releaseId: { $in: ids } }, { _id: 1 }).lean();",
        ].join('\n')
      )
    ).toEqual([6, 7]);
  });

  it('is how every public read loads formats; full loads are only the listed ones', () => {
    const fullLoads = Object.fromEntries(
      repositorySources()
        .map(({ path, source }) => [path, formatLoadsOfEveryFormat(source).length] as const)
        .filter(([, count]) => count > 0)
    );

    expect(fullLoads).toEqual(
      Object.fromEntries(
        Object.entries(NON_PUBLIC_FORMAT_LOADS).map(([path, { count }]) => [path, count])
      )
    );
  });
});
