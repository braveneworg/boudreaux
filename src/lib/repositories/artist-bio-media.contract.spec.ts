/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: a bio regeneration's media on a real MongoDB. The rows a human
// owns — custom images and links, and linked images — are kept; generated
// and legacy rows are replaced; an incoming row whose URL repeats a kept
// one, or an earlier incoming one, in any case, is not stored again. Runs
// only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const url = (name: string): string => `${prefix}${name}`;

const image = (name: string) => ({
  url: url(name),
  thumbnailUrl: null,
  title: null,
  attribution: null,
  license: null,
  licenseUrl: null,
  sourceUrl: null,
  originalUrl: null,
  width: null,
  height: null,
  isPrimary: false,
  kind: null,
  alt: null,
  hasFace: null,
  faceScore: null,
  sortOrder: 0,
});

const link = (name: string) => ({ label: name, url: url(name), kind: null, sortOrder: 0 });

afterAll(async () => {
  await removeSeeded();
});

describe('ArtistRepository replaceBioContent media (Docker Mongo contract)', () => {
  it('keeps the rows a human owns, replaces the rest, and stores no URL twice', async () => {
    const artistId = await seed('artist');
    await seed('artistBioImage', { artistId, url: url('custom'), origin: 'custom' });
    await seed('artistBioImage', { artistId, url: url('linked'), origin: 'linked' });
    await seed('artistBioImage', { artistId, url: url('old'), origin: 'generated' });
    await seed('artistBioImage', { artistId, url: url('legacy') });
    await seed('artistBioLink', { artistId, url: url('custom-link'), origin: 'custom' });
    await seed('artistBioLink', { artistId, url: url('old-link'), origin: 'generated' });

    await ArtistRepository.replaceBioContent(artistId, {
      shortBio: '<p>short</p>',
      bio: '<p>long</p>',
      altBio: '<p>alt</p>',
      genres: null,
      bioModel: 'fake/deterministic',
      images: [image('CUSTOM'), image('LINKED'), image('new')],
      links: [link('CUSTOM-LINK'), link('new-link'), link('NEW-LINK')],
    });

    const stored = async (model: 'artistBioImage' | 'artistBioLink'): Promise<string[][]> =>
      (await findRows(model, { artistId }, ['url', 'origin']))
        .map(({ url: stored, origin }) => [stored.replace(prefix, ''), String(origin)])
        .sort();
    expect({
      images: await stored('artistBioImage'),
      links: await stored('artistBioLink'),
    }).toEqual({
      images: [
        ['custom', 'custom'],
        ['linked', 'linked'],
        ['new', 'generated'],
      ],
      links: [
        ['custom-link', 'custom'],
        ['new-link', 'generated'],
      ],
    });
  });
});
