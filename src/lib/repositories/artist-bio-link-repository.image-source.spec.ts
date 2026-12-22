/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  LINK_ID,
  URL,
  createAnswers,
  highestSortOrder,
  linkRow,
  links,
  storedLink,
} from '@/test-utils/bio-link-rows';
import { fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { ArtistBioLinkRepository } from './artist-bio-link-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The image-source role: a link the images-from-links job reads photos
// from, kept beside or instead of its reference role.

describe('ArtistBioLinkRepository image-source role', () => {
  beforeEach(() => useFakeModels({ artistBioLink: links }));

  it('findImageSources lists the artist rows flagged imageSource in sort order', async () => {
    const query = fakeQuery([storedLink({ imageSource: true })]);
    links.find.mockReturnValueOnce(query);

    const rows = await ArtistBioLinkRepository.findImageSources(ARTIST_ID);

    expect(rows).toEqual([linkRow({ imageSource: true })]);
    expect(links.find.mock.calls).toEqual([[{ artistId: ARTIST_ID, imageSource: true }]]);
    expect(query.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
  });

  it('upsertImageSource creates an image-only custom row when the URL is new', async () => {
    links.findOne.mockReturnValueOnce(fakeQuery(null));
    highestSortOrder(1);
    createAnswers({ sortOrder: 2, reference: false, imageSource: true });

    const row = await ArtistBioLinkRepository.upsertImageSource(
      ARTIST_ID,
      'https://x.test/p',
      'x.test'
    );

    expect(row).toEqual(linkRow({ sortOrder: 2, reference: false, imageSource: true }));
    expect(links.create.mock.calls).toEqual([
      [
        {
          artistId: ARTIST_ID,
          label: 'x.test',
          url: 'https://x.test/p',
          kind: 'other',
          origin: 'custom',
          sortOrder: 2,
          reference: false,
          imageSource: true,
        },
      ],
    ]);
  });

  it('upsertImageSource flags an existing row and promotes it to custom so regeneration keeps it', async () => {
    links.findOne.mockReturnValueOnce(
      fakeQuery(storedLink({ origin: 'generated', imageSource: false }))
    );
    links.findOneAndUpdate.mockReturnValueOnce(
      fakeQuery(storedLink({ origin: 'custom', imageSource: true }))
    );

    const row = await ArtistBioLinkRepository.upsertImageSource(ARTIST_ID, URL, 'x.test');

    expect(row).toEqual(linkRow({ origin: 'custom', imageSource: true }));
    expect(links.create.mock.calls).toEqual([]);
    expect(links.findOneAndUpdate.mock.calls).toEqual([
      [
        { _id: LINK_ID },
        { $set: { imageSource: true, origin: 'custom' } },
        { returnDocument: 'after' },
      ],
    ]);
  });

  it('upsertImageSource returns an existing flagged row untouched', async () => {
    links.findOne.mockReturnValueOnce(fakeQuery(storedLink({ imageSource: true })));

    const row = await ArtistBioLinkRepository.upsertImageSource(ARTIST_ID, URL, 'x.test');

    expect(row).toEqual(linkRow({ imageSource: true }));
    expect([links.findOneAndUpdate.mock.calls, links.create.mock.calls]).toEqual([[], []]);
  });

  it('removeImageSource deletes a row that is image-source only', async () => {
    links.findOne.mockReturnValueOnce(
      fakeQuery(storedLink({ reference: false, imageSource: true }))
    );
    links.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

    const removed = await ArtistBioLinkRepository.removeImageSource(ARTIST_ID, LINK_ID);

    expect(removed).toBe(true);
    expect(links.deleteOne.mock.calls).toEqual([[{ _id: LINK_ID }]]);
    expect(links.updateOne.mock.calls).toEqual([]);
  });

  it('removeImageSource only clears the flag when the row is also a reference link', async () => {
    links.findOne.mockReturnValueOnce(
      fakeQuery(storedLink({ reference: null, imageSource: true }))
    );
    links.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

    const removed = await ArtistBioLinkRepository.removeImageSource(ARTIST_ID, LINK_ID);

    expect(removed).toBe(true);
    expect(links.updateOne.mock.calls).toEqual([
      [{ _id: LINK_ID }, { $set: { imageSource: false } }],
    ]);
    expect(links.deleteOne.mock.calls).toEqual([]);
  });

  it('removeImageSource returns false when the row is not an image source of that artist', async () => {
    links.findOne.mockReturnValueOnce(fakeQuery(null));

    const removed = await ArtistBioLinkRepository.removeImageSource(ARTIST_ID, LINK_ID);

    expect(removed).toBe(false);
    expect(links.findOne.mock.calls).toEqual([
      [{ _id: LINK_ID, artistId: ARTIST_ID, imageSource: true }],
    ]);
  });
});
