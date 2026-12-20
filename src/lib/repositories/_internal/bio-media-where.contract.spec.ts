/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import {
  deleteRows,
  findRowIds,
  insertRow,
  readDocument,
} from '@/test-utils/contract-db/contract-database';
import { rowsMatching, type FragmentWhere } from '@/test-utils/contract-db/data-library';

import { bioLinkFilter, bioLinkWhere, bioMediaFilter, bioMediaWhere } from './bio-media-where';

// Contract: the bio-media fragments match exactly the rows the rule says on a
// real MongoDB, for every way `origin` (both models) and `reference` (links)
// can be stored. Runs only under `pnpm run test:db`.

type OriginStorage = 'absent' | 'null' | 'generated' | 'custom';
type ReferenceStorage = 'absent' | 'null' | 'true' | 'false';

const ORIGINS: OriginStorage[] = ['absent', 'null', 'generated', 'custom'];
const REFERENCES: ReferenceStorage[] = ['absent', 'null', 'true', 'false'];

const originFor = (storage: OriginStorage): string | null | undefined =>
  storage === 'absent' ? undefined : storage === 'null' ? null : storage;
const referenceFor = (storage: ReferenceStorage): boolean | null | undefined =>
  storage === 'absent' ? undefined : storage === 'null' ? null : storage === 'true';

const prefix = `__contract:${randomUUID()}:`;
let artistId = '';

const imageUrlOf = (origin: OriginStorage): string => `${prefix}image:origin=${origin}`;
const linkUrlOf = (origin: OriginStorage, reference: ReferenceStorage): string =>
  `${prefix}link:origin=${origin}:reference=${reference}`;

const expectImages = (predicate: (origin: OriginStorage) => boolean): string[] =>
  ORIGINS.filter(predicate).map(imageUrlOf).sort();
const expectLinks = (
  predicate: (origin: OriginStorage, reference: ReferenceStorage) => boolean
): string[] =>
  ORIGINS.flatMap((origin) =>
    REFERENCES.filter((reference) => predicate(origin, reference)).map((reference) =>
      linkUrlOf(origin, reference)
    )
  ).sort();

const findImages = async (where: FragmentWhere<'artistBioImage'>): Promise<string[]> => {
  const rows = await rowsMatching.artistBioImage({ artistId }, where);
  return rows.map(({ url }) => url).sort();
};
const findLinks = async (where: FragmentWhere<'artistBioLink'>): Promise<string[]> => {
  const rows = await rowsMatching.artistBioLink({ artistId }, where);
  return rows.map(({ url }) => url).sort();
};

beforeAll(async () => {
  artistId = await insertRow('artist', {
    firstName: prefix,
    surname: 'contract',
    slug: `${prefix}slug`,
  });

  // One image per origin storage, one link per (origin, reference) pair.
  // An `undefined` field is not stored, `reference` included although it has a
  // default: the "absent" rows are the documents a legacy write left.
  for (const origin of ORIGINS) {
    await insertRow('artistBioImage', {
      artistId,
      url: imageUrlOf(origin),
      origin: originFor(origin),
    });
    for (const reference of REFERENCES) {
      await insertRow('artistBioLink', {
        artistId,
        label: 'contract',
        url: linkUrlOf(origin, reference),
        origin: originFor(origin),
        reference: referenceFor(reference),
      });
    }
  }
});

afterAll(async () => {
  await deleteRows('artistBioImage', { artistId });
  await deleteRows('artistBioLink', { artistId });
  await deleteRows('artist', { id: artistId });
});

describe('bioMediaWhere (Docker Mongo contract)', () => {
  it('seeds one image per origin storage and one link per pair', async () => {
    expect(await findImages({})).toEqual(expectImages(() => true));
    expect(await findLinks({})).toEqual(expectLinks(() => true));
  });

  it('generatedOrLegacy matches generated, null and absent origin on both models', async () => {
    expect(await findImages(bioMediaWhere.generatedOrLegacy)).toEqual(
      expectImages((origin) => origin !== 'custom')
    );
    expect(await findLinks(bioMediaWhere.generatedOrLegacy)).toEqual(
      expectLinks((origin) => origin !== 'custom')
    );
  });

  it('a bare null filter misses the absent row (the defect this fragment replaces)', async () => {
    expect(await findImages({ origin: null })).toEqual([imageUrlOf('null')]);
  });

  it('custom matches only an explicit custom origin', async () => {
    expect(await findImages(bioMediaWhere.custom)).toEqual(
      expectImages((origin) => origin === 'custom')
    );
  });

  it('the filters match the same rows as the wheres, on both models', async () => {
    const urlsOf = async (
      model: 'artistBioImage' | 'artistBioLink',
      filter: object
    ): Promise<string[]> =>
      (
        await dataModel(model)
          .find({ artistId, ...filter }, { url: 1 })
          .lean()
      )
        .map(({ url }) => url)
        .sort();

    expect([
      await urlsOf('artistBioImage', bioMediaFilter.generatedOrLegacy),
      await urlsOf('artistBioLink', bioMediaFilter.generatedOrLegacy),
      await urlsOf('artistBioImage', bioMediaFilter.custom),
    ]).toEqual([
      expectImages((origin) => origin !== 'custom'),
      expectLinks((origin) => origin !== 'custom'),
      expectImages((origin) => origin === 'custom'),
    ]);
  });
});

describe('bioLinkWhere (Docker Mongo contract)', () => {
  it('the absent-reference rows are genuinely unset, not defaulted', async () => {
    const ids = await findRowIds('artistBioLink', { artistId });
    const links = await Promise.all(ids.map((id) => readDocument('artistBioLink', id)));
    const unset = links.filter((link) => link && !('reference' in link));

    expect(unset.map((link) => String(link?.url)).sort()).toEqual(
      expectLinks((_, reference) => reference === 'absent')
    );
  });

  it('reference matches true, null and absent — only an explicit false opts out', async () => {
    expect(await findLinks(bioLinkWhere.reference)).toEqual(
      expectLinks((_, reference) => reference !== 'false')
    );
  });

  it('the reference filter matches the same rows as the where', async () => {
    const rows = await dataModel('artistBioLink')
      .find({ artistId, ...bioLinkFilter.reference }, { url: 1 })
      .lean();

    expect(rows.map(({ url }) => url).sort()).toEqual(
      expectLinks((_, reference) => reference !== 'false')
    );
  });
});
