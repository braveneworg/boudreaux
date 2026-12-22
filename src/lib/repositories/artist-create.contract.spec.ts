/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows, findRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: creating an artist on a real MongoDB. The admin's create
// answers the admin payload, writes the links composite whole, and links
// each platform url it is given — creating one no row has, taking over one
// that exists without rewriting it; the find-or-create flow's create answers
// the name. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const newUrlIds: string[] = [];

const LINKS = {
  websites: [{ label: null, url: `${prefix}site` }],
  social: [],
  contact: [],
};

afterAll(async () => {
  await deleteRows('url', { id: newUrlIds });
  await deleteRows('artist', { slug: { startsWith: prefix } });
  await removeSeeded();
});

describe('ArtistRepository create (Docker Mongo contract)', () => {
  it('answers the admin payload, with its links and every url it was given', async () => {
    const existing = await seed('url', { artistId: await seed('artist'), url: `${prefix}old` });
    const fresh = new ObjectId().toHexString();
    newUrlIds.push(fresh);

    const artist = await ArtistRepository.create({
      firstName: 'New',
      surname: 'Artist',
      slug: `${prefix}new`,
      links: LINKS,
      urls: [
        { id: fresh, platform: 'SPOTIFY', url: `${prefix}fresh` },
        { id: existing, platform: 'SPOTIFY', url: `${prefix}ignored` },
      ],
    });

    expect({
      artist: [artist.slug, artist.links, artist.labels, artist.releases],
      urls: artist.urls
        .map(({ id, url, platform, artistId }) => [id, url, platform, artistId])
        .sort(),
    }).toEqual({
      artist: [`${prefix}new`, LINKS, [], []],
      urls: [
        [
          existing,
          `${prefix}old`,
          (await readRow('url', existing, ['platform'])).platform,
          artist.id,
        ],
        [fresh, `${prefix}fresh`, 'SPOTIFY', artist.id],
      ].sort(),
    });
  });

  it('stores no links for an artist created without them', async () => {
    const artist = await ArtistRepository.create({
      firstName: 'Plain',
      surname: 'Artist',
      slug: `${prefix}plain`,
    });

    expect([artist.links, artist.urls, artist.publishedOn, artist.deletedOn]).toEqual([
      null,
      [],
      null,
      null,
    ]);
  });

  it('answers only the name for the find-or-create flow, and stores the artist', async () => {
    const created = await ArtistRepository.createWithSelect({
      firstName: 'Named',
      surname: 'Artist',
      displayName: 'The Named',
      slug: `${prefix}named`,
    });

    expect({
      created,
      stored: await findRows('artist', { slug: `${prefix}named` }, ['id', 'displayName']),
    }).toEqual({
      created: { id: created.id, displayName: 'The Named', firstName: 'Named', surname: 'Artist' },
      stored: [{ id: created.id, displayName: 'The Named' }],
    });
  });
});
