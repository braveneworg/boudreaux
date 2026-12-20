/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST,
  ARTIST_ID,
  artistUrls,
  artists,
  bioImages,
  bioLinks,
  credits,
  featuredLinks,
  labels,
  members,
  storedArtist,
  urls,
  useArtistAdminFakes,
  videoCredits,
} from '@/test-utils/artist-admin-rows';
import { FAKE_SESSION, fakeQuery } from '@/test-utils/fake-data-model';

import { creditSort } from './_internal/credit-order';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const RELEASE = '64b7f0c2a1b2c3d4e5f60b11';
const BY_ARTIST = { artistId: ARTIST_ID };

/** The artist is stored, and its own delete matches it. */
const artistStored = (): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(storedArtist());
  artists.findById.mockReturnValueOnce(reading);
  artists.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST }]));
  artists.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));
  return reading;
};

describe('ArtistRepository delete', () => {
  beforeEach(useArtistAdminFakes);

  it('deletes an artist by id inside a single transaction, answering its scalars', async () => {
    const reading = artistStored();

    const result = await ArtistRepository.delete(ARTIST_ID);

    expect(result).toMatchObject({ id: ARTIST_ID, slug: 'ceschi' });
    expect(reading.chain).toEqual([['session', FAKE_SESSION], ['orFail'], ['lean']]);
    expect(artists.deleteMany.mock.calls).toEqual([[{ _id: { $in: [ARTIST] } }]]);
  });

  it('deletes the join rows scoped to the artist first', async () => {
    artistStored();

    await ArtistRepository.delete(ARTIST_ID);

    expect(
      [labels, credits, featuredLinks, artistUrls, bioImages, bioLinks, videoCredits].map(
        (model) => model.deleteMany.mock.calls
      )
    ).toEqual(Array.from({ length: 7 }, () => [[BY_ARTIST]]));
  });

  // Positions stay dense (0..n-1) on every release the artist was credited
  // on. The service refuses to delete a release's album artist, so only a
  // later credit is ever removed here.
  it('renumbers the remaining credits of each release the artist was credited on', async () => {
    artistStored();
    credits.distinct.mockReturnValueOnce(fakeQuery([RELEASE]));
    const remaining = fakeQuery([
      { _id: 'c0', position: 0 },
      { _id: 'c2', position: 2 },
    ]);
    credits.find.mockReturnValueOnce(remaining);

    await ArtistRepository.delete(ARTIST_ID);

    expect({
      credited: credits.distinct.mock.calls,
      read: [credits.find.mock.calls[0]?.[0], remaining.chain[0]],
      renumbered: credits.updateOne.mock.calls,
    }).toEqual({
      credited: [['releaseId', BY_ARTIST]],
      read: [{ releaseId: RELEASE }, ['sort', creditSort]],
      renumbered: [[{ _id: 'c2' }, { $set: { position: 1 } }]],
    });
  });

  it('deletes band-membership rows in both directions', async () => {
    artistStored();

    await ArtistRepository.delete(ARTIST_ID);

    expect(members.deleteMany.mock.calls).toEqual([
      [{ $or: [{ artistId: ARTIST_ID }, { memberId: ARTIST_ID }] }],
    ]);
  });

  it('deletes artist-scoped urls by the delete rules', async () => {
    artistStored();

    await ArtistRepository.delete(ARTIST_ID);

    expect(urls.find.mock.calls).toEqual([[BY_ARTIST, { _id: 1 }]]);
  });

  it('removes every related row before the artist row', async () => {
    artistStored();

    await ArtistRepository.delete(ARTIST_ID);

    const artistOrder = artists.deleteMany.mock.invocationCallOrder[0] ?? 0;
    const relatedOrders = [
      members,
      labels,
      credits,
      featuredLinks,
      artistUrls,
      bioImages,
      bioLinks,
      videoCredits,
    ].map((model) => model.deleteMany.mock.invocationCallOrder[0] ?? Infinity);
    expect(
      [...relatedOrders, urls.find.mock.invocationCallOrder[0] ?? Infinity].map(
        (order) => order < artistOrder
      )
    ).toEqual(Array.from({ length: 9 }, () => true));
  });
});
