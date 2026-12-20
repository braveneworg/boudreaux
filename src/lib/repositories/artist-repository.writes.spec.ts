/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST,
  ARTIST_ID,
  artists,
  storedArtist,
  urls,
  useArtistAdminFakes,
} from '@/test-utils/artist-admin-rows';
import { FAKE_SESSION, fakeQuery } from '@/test-utils/fake-data-model';

import { artistFilter } from './_internal/artist-filter';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const DATA = { firstName: 'John', surname: 'Doe', displayName: 'John Doe', slug: 'john-doe' };
const AFTER = { returnDocument: 'after' };

/** Have the artist create answer the stored artist. */
const createAnswers = (): void => {
  artists.create.mockResolvedValueOnce([{ _id: ARTIST, toObject: () => storedArtist(DATA) }]);
};

/** Have the next artist update answer the stored artist, and return its query. */
const updateAnswers = (): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(storedArtist({ displayName: 'New' }));
  artists.findOneAndUpdate.mockReturnValueOnce(query);
  return query;
};

describe('ArtistRepository writes', () => {
  beforeEach(useArtistAdminFakes);

  describe('create', () => {
    it('stores the scalar data in a transaction and answers the admin payload', async () => {
      createAnswers();

      const result = await ArtistRepository.create(DATA);

      expect(artists.create.mock.calls).toEqual([[[DATA], { session: FAKE_SESSION }]]);
      expect(result).toMatchObject({ id: ARTIST_ID, ...DATA, labels: [], urls: [], releases: [] });
    });

    it('links each nested url, creating one no row has without rewriting one that exists', async () => {
      createAnswers();

      await ArtistRepository.create({
        ...DATA,
        urls: [{ id: 'u1', platform: 'SPOTIFY', url: 'https://x' }],
      });

      expect(urls.updateOne.mock.calls).toEqual([
        [
          { _id: 'u1' },
          {
            $set: { artistId: ARTIST_ID },
            $setOnInsert: { platform: 'SPOTIFY', url: 'https://x' },
          },
          { upsert: true },
        ],
      ]);
      expect(artists.create.mock.calls[0]?.[0]).toEqual([DATA]);
    });
  });

  describe('createWithSelect', () => {
    it('creates an artist answering only the name projection', async () => {
      createAnswers();

      const result = await ArtistRepository.createWithSelect(DATA);

      expect(result).toEqual({
        id: ARTIST_ID,
        displayName: 'John Doe',
        firstName: 'John',
        surname: 'Doe',
      });
      expect(artists.create.mock.calls).toEqual([[[DATA], { session: FAKE_SESSION }]]);
    });
  });

  describe('update', () => {
    it('updates an artist by id and answers the admin payload, NOT_FOUND for no artist', async () => {
      const query = updateAnswers();

      const result = await ArtistRepository.update(ARTIST_ID, { displayName: 'New' });

      expect(result).toMatchObject({ id: ARTIST_ID, displayName: 'New', labels: [] });
      expect(artists.findOneAndUpdate.mock.calls).toEqual([
        [{ _id: ARTIST_ID }, { $set: { displayName: 'New' } }, AFTER],
      ]);
      expect(query.chain).toEqual([['orFail'], ['lean']]);
    });

    // ADR-0020: the composite is written whole; `null` means "none", which
    // removes the field.
    it('writes a links composite whole', async () => {
      updateAnswers();
      const links = {
        websites: [{ label: null, url: 'https://example.com' }],
        social: [],
        contact: [
          {
            heading: 'Booking',
            links: [{ label: 'Agent', description: 'Books US tours', url: 'mailto:a@example.com' }],
          },
        ],
      };

      await ArtistRepository.update(ARTIST_ID, { links });

      expect(artists.findOneAndUpdate.mock.calls[0]?.[1]).toEqual({ $set: { links } });
    });

    it('unsets the links composite for a null, and writes no field left undefined', async () => {
      updateAnswers();

      await ArtistRepository.update(ARTIST_ID, { links: null, bio: undefined });

      expect(artists.findOneAndUpdate.mock.calls[0]?.[1]).toEqual({ $unset: { links: 1 } });
    });

    it('writes no publisher, and opens no transaction, for an update that does not publish', async () => {
      const query = updateAnswers();

      await ArtistRepository.update(ARTIST_ID, { displayName: 'New' }, { publishedBy: 'admin-1' });

      expect([artists.updateMany.mock.calls, query.chain]).toEqual([[], [['orFail'], ['lean']]]);
    });

    // A save of a public artist sends its publishedOn again; the publisher is
    // recorded only on the write that first publishes it, so the stamp is
    // gated on the stored artist being unpublished, in the update's own
    // transaction.
    it('records the publisher only where the artist is not yet published', async () => {
      const publishedOn = new Date('2026-10-04');
      const stamping = fakeQuery({ matchedCount: 1 });
      artists.updateMany.mockReturnValueOnce(stamping);
      const updating = updateAnswers();

      await ArtistRepository.update(ARTIST_ID, { publishedOn }, { publishedBy: 'admin-1' });

      expect({
        stamped: artists.updateMany.mock.calls,
        updated: artists.findOneAndUpdate.mock.calls,
        sessions: [stamping.chain, updating.chain],
      }).toEqual({
        stamped: [
          [{ _id: ARTIST_ID, ...artistFilter.unpublished }, { $set: { publishedBy: 'admin-1' } }],
        ],
        updated: [[{ _id: ARTIST_ID }, { $set: { publishedOn } }, AFTER]],
        sessions: [[['session', FAKE_SESSION]], [['session', FAKE_SESSION], ['orFail'], ['lean']]],
      });
    });
  });
});
