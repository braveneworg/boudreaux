/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { ArtistLinks } from '@/lib/types/domain/artist';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import type { StoredArtistLinks } from '@/test-utils/contract-db/stored-rows';

import { ArtistRepository } from './artist-repository';

// Contract: what a real MongoDB returns for the `Artist.links` composite
// (ADR-0020) in each way it can be stored — absent, a full document, and a
// document an older write left without one of its lists or without a contact
// link's description — and that a write replaces the whole composite and
// keeps the admin's order. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

const createArtist = (key: string, links?: StoredArtistLinks): Promise<string> =>
  insertRow('artist', {
    firstName: prefix,
    surname: key,
    slug: `${prefix}${key}`,
    links,
  });

/** An artist whose links the repository wrote. */
const createArtistWithLinks = async (key: string, links: ArtistLinks): Promise<string> => {
  const id = await createArtist(key);
  await ArtistRepository.update(id, { links });
  return id;
};

const readLinks = async (id: string) => (await ArtistRepository.findById(id))?.links;

afterAll(async () => {
  await deleteRows('artist', { firstName: prefix });
});

describe('Artist.links composite', () => {
  it('reads an absent composite as null', async () => {
    const id = await createArtist('absent');

    expect(await readLinks(id)).toBeNull();
  });

  it('reads a stored composite back whole, lists in the written order', async () => {
    const id = await createArtistWithLinks('full', {
      websites: [
        { label: 'Official site', url: 'https://example.com' },
        { label: null, url: 'https://example.bandcamp.com' },
      ],
      social: [{ label: null, url: 'https://www.instagram.com/example' }],
      contact: [
        {
          heading: 'Booking',
          links: [
            {
              label: 'Agency',
              description: 'Books North American tours',
              url: 'mailto:booking@example.com',
            },
            { label: 'Phone', description: null, url: 'tel:+18605550134' },
          ],
        },
        { heading: 'Merch', links: [] },
      ],
    });

    expect(await readLinks(id)).toEqual({
      websites: [
        { label: 'Official site', url: 'https://example.com' },
        { label: null, url: 'https://example.bandcamp.com' },
      ],
      social: [{ label: null, url: 'https://www.instagram.com/example' }],
      contact: [
        {
          heading: 'Booking',
          links: [
            {
              label: 'Agency',
              description: 'Books North American tours',
              url: 'mailto:booking@example.com',
            },
            { label: 'Phone', description: null, url: 'tel:+18605550134' },
          ],
        },
        { heading: 'Merch', links: [] },
      ],
    });
  });

  it('reads back the description a contact link was written with', async () => {
    const id = await createArtistWithLinks('description', {
      websites: [],
      social: [],
      contact: [
        {
          heading: 'Booking',
          links: [
            { label: null, description: 'Books North American tours', url: 'mailto:a@example.com' },
          ],
        },
      ],
    });

    expect((await readLinks(id))?.contact[0].links).toEqual([
      { label: null, description: 'Books North American tours', url: 'mailto:a@example.com' },
    ]);
  });

  it('reads a contact link written without a description as description null', async () => {
    const id = await createArtistWithLinks('no-description', {
      websites: [],
      social: [],
      contact: [
        {
          heading: 'Booking',
          links: [{ label: 'Agent', description: null, url: 'mailto:a@example.com' }],
        },
      ],
    });

    expect((await readLinks(id))?.contact[0].links).toEqual([
      { label: 'Agent', description: null, url: 'mailto:a@example.com' },
    ]);
  });

  // A contact link stored before the description existed has no such key in
  // its document. Prisma reads it as `null`, so no backfill is needed.
  it('reads a raw contact link with no description key as description null', async () => {
    const id = await createArtist('raw-contact', {
      websites: [],
      social: [],
      contact: [{ heading: 'Booking', links: [{ label: 'Agent', url: 'mailto:a@example.com' }] }],
    });

    expect((await readLinks(id))?.contact[0].links).toEqual([
      { label: 'Agent', description: null, url: 'mailto:a@example.com' },
    ]);
  });

  // The description belongs to Contact & Misc alone: `ArtistLink` has no such
  // field, so a website or social link never reads one back.
  it('reads website and social links back with only a label and a url', async () => {
    const id = await createArtistWithLinks('flat', {
      websites: [{ label: 'Official site', url: 'https://example.com' }],
      social: [{ label: null, url: 'https://www.instagram.com/example' }],
      contact: [],
    });

    const links = await readLinks(id);

    expect(
      [...(links?.websites ?? []), ...(links?.social ?? [])].map((link) => Object.keys(link))
    ).toEqual([
      ['label', 'url'],
      ['label', 'url'],
    ]);
  });

  // A document written before a section existed has no such list at all.
  // Prisma reads a missing composite list as an empty one, so the page and
  // the form never see `undefined` for a section.
  it('reads a missing section list as an empty list', async () => {
    const id = await createArtist('partial', { websites: [{ url: 'https://example.com' }] });

    expect(await readLinks(id)).toEqual({
      websites: [{ label: null, url: 'https://example.com' }],
      social: [],
      contact: [],
    });
  });

  it('replaces the whole composite on an update, dropping what the write omits', async () => {
    const id = await createArtist('replace', {
      websites: [{ url: 'https://old.example.com' }],
      social: [{ url: 'https://www.instagram.com/old' }],
      contact: [{ heading: 'Booking', links: [{ url: 'mailto:old@example.com' }] }],
    });

    await ArtistRepository.update(id, {
      links: {
        websites: [
          { label: null, url: 'https://b.example.com' },
          { label: null, url: 'https://a.example.com' },
        ],
        social: [],
        contact: [],
      },
    });

    expect(await readLinks(id)).toEqual({
      websites: [
        { label: null, url: 'https://b.example.com' },
        { label: null, url: 'https://a.example.com' },
      ],
      social: [],
      contact: [],
    });
  });

  it('unsets the composite when the update writes null', async () => {
    const id = await createArtist('unset', { websites: [], social: [], contact: [] });

    await ArtistRepository.update(id, { links: null });

    expect(await readLinks(id)).toBeNull();
  });
});
