/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CreditDecisionError } from '@/lib/types/domain/errors';
import type { CreateReleaseData } from '@/lib/types/domain/release';
import { FAKE_SESSION, fakeQuery } from '@/test-utils/fake-data-model';
import {
  AT,
  RELEASE_ID,
  answers,
  chainOf,
  creditsStored,
  fakes,
  relationsStored,
  storedRelease,
  useReleaseFakes,
} from '@/test-utils/release-rows';

import { ReleaseRepository } from './release-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { release: releases, artistRelease: credits, artist: artists } = fakes;
const IN_SESSION = ['session', FAKE_SESSION];
const AFTER = { returnDocument: 'after' };
const createData: CreateReleaseData = {
  title: 'Test Album',
  releasedOn: AT,
  coverArt: 'c.webp',
  formats: ['DIGITAL'],
};
const NOT_FOUND = { name: 'DataError', code: 'NOT_FOUND' };

/** Every query the detail read-back made, by its chained calls. */
const readBackChains = () =>
  [
    fakes.image.find,
    credits.find,
    artists.find,
    fakes.releaseDigitalFormat.find,
    fakes.releaseDigitalFormatFile.find,
    fakes.releaseUrl.find,
    fakes.url.find,
  ].map((method) => chainOf(method));

const WHOLE = {
  id: RELEASE_ID,
  title: 'Test Album',
  labels: [],
  images: [{ id: 'image-1' }, { id: 'image-2' }],
  artistReleases: [{ position: 0, artist: { id: 'artist-1', displayName: 'Ada' } }],
  digitalFormats: [{ id: 'format-1', files: [{ id: 'file-1' }] }],
  releaseUrls: [{ id: 'link-1', url: { id: 'url-1' } }],
};

describe('ReleaseRepository writes', () => {
  beforeEach(() => {
    useReleaseFakes();
    releases.create.mockResolvedValue([{ toObject: () => storedRelease() }]);
    answers(releases.findOneAndUpdate, storedRelease());
    creditsStored({ _id: 'artist-1', displayName: 'Ada' });
    relationsStored();
  });

  describe('createWithCredits', () => {
    it('creates the release and its credits in one transaction', async () => {
      await ReleaseRepository.createWithCredits(createData, ['artist-b', 'artist-a']);

      expect([releases.create.mock.calls, credits.insertMany.mock.calls]).toEqual([
        [[[createData], { session: FAKE_SESSION }]],
        [
          [
            [
              { artistId: 'artist-b', releaseId: RELEASE_ID, position: 0 },
              { artistId: 'artist-a', releaseId: RELEASE_ID, position: 1 },
            ],
            { session: FAKE_SESSION },
          ],
        ],
      ]);
    });

    it('stores the release under the id its caller chose', async () => {
      await ReleaseRepository.createWithCredits({ ...createData, id: RELEASE_ID }, []);

      expect(releases.create.mock.calls).toEqual([
        [[{ ...createData, _id: RELEASE_ID }], { session: FAKE_SESSION }],
      ]);
    });

    it('returns the release as the transaction left it, with every relation', async () => {
      const created = await ReleaseRepository.createWithCredits(createData, ['artist-1']);

      expect(created).toMatchObject(WHOLE);
      expect(readBackChains()).toEqual(Array(7).fill(expect.arrayContaining([IN_SESSION])));
    });
  });

  describe('updateWithCredits', () => {
    const publish = {
      decisions: { publishArtistIds: ['artist-1'], keepHiddenArtistIds: [] },
      publishedBy: 'admin-1',
      now: AT,
    };

    beforeEach(() => {
      answers(credits.distinct, ['artist-1']);
      answers(fakes.artistBioImage.find, [{ artistId: 'artist-1', displayOrder: 0, alt: 'a' }]);
    });

    it('writes the release, its credits and its artists in one transaction', async () => {
      await ReleaseRepository.updateWithCredits(
        RELEASE_ID,
        { title: 'New', catalogNumber: undefined, publishedAt: AT },
        { artistIds: ['artist-1'], publish }
      );

      expect({
        release: releases.findOneAndUpdate.mock.calls,
        releaseChain: chainOf(releases.findOneAndUpdate),
        dropped: credits.deleteMany.mock.calls,
        stamped: credits.updateOne.mock.calls.map(([filter, update]) => [filter, update]),
        published: artists.updateMany.mock.calls.map(([, update]) => update),
        chains: [credits.deleteMany, credits.updateOne, artists.updateMany].map((m) => chainOf(m)),
      }).toEqual({
        // A field left undefined is not written.
        release: [[{ _id: RELEASE_ID }, { $set: { title: 'New', publishedAt: AT } }, AFTER]],
        releaseChain: [IN_SESSION, ['orFail'], ['lean']],
        dropped: [[{ releaseId: RELEASE_ID, artistId: { $nin: ['artist-1'] } }]],
        stamped: [[{ artistId: 'artist-1', releaseId: RELEASE_ID }, { $set: { position: 0 } }]],
        published: [{ $set: { publishedOn: AT, publishedBy: 'admin-1' } }],
        chains: [[IN_SESSION], [IN_SESSION], [IN_SESSION]],
      });
    });

    it('leaves the stored credits alone when the write lists none', async () => {
      await ReleaseRepository.updateWithCredits(RELEASE_ID, { title: 'New' }, {});

      expect([credits.deleteMany.mock.calls, credits.updateOne.mock.calls]).toEqual([[], []]);
    });

    it('checks and publishes no artist when the write does not publish', async () => {
      await ReleaseRepository.updateWithCredits(RELEASE_ID, {}, { artistIds: ['artist-1'] });

      expect([credits.distinct.mock.calls, artists.updateMany.mock.calls]).toEqual([[], []]);
    });

    it('fails, without a read-back, when a credit is undecided', async () => {
      const undecided = {
        ...publish,
        decisions: { publishArtistIds: [], keepHiddenArtistIds: [] },
      };

      await expect(
        ReleaseRepository.updateWithCredits(RELEASE_ID, { publishedAt: AT }, { publish: undecided })
      ).rejects.toThrow(CreditDecisionError);
      expect(fakes.image.find).not.toHaveBeenCalled();
    });

    it('returns the release as the transaction left it, with every relation', async () => {
      const updated = await ReleaseRepository.updateWithCredits(RELEASE_ID, { title: 'New' }, {});

      expect(updated).toMatchObject(WHOLE);
      expect(readBackChains()).toEqual(Array(7).fill(expect.arrayContaining([IN_SESSION])));
    });

    it('surfaces a release that is not stored as NOT_FOUND', async () => {
      const none = Object.assign(new Error('none'), { name: 'DocumentNotFoundError' });
      releases.findOneAndUpdate.mockImplementation(() => fakeQuery(null, none));

      await expect(ReleaseRepository.updateWithCredits(RELEASE_ID, {}, {})).rejects.toMatchObject(
        NOT_FOUND
      );
    });
  });

  describe('updateData', () => {
    it('updates without reading relations, answering the scalars', async () => {
      const updated = await ReleaseRepository.updateData(RELEASE_ID, { deletedOn: null });

      expect(updated).toMatchObject({ id: RELEASE_ID, title: 'Test Album', notes: [] });
      expect(updated).not.toHaveProperty('images');
      expect(releases.findOneAndUpdate.mock.calls).toEqual([
        [{ _id: RELEASE_ID }, { $set: { deletedOn: null } }, AFTER],
      ]);
      expect(fakes.image.find).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    const byRelease = { releaseId: RELEASE_ID };

    beforeEach(() => {
      answers(releases.findOne, storedRelease());
      answers(releases.find, [{ _id: RELEASE_ID }]);
    });

    it('returns the S3-cleanup view it read inside the transaction', async () => {
      const { images, digitalFormats } = WHOLE;

      const deleted = await ReleaseRepository.delete(RELEASE_ID);

      expect(deleted).toMatchObject({ id: RELEASE_ID, images, digitalFormats });
      expect([releases.findOne, fakes.image.find].map((m) => chainOf(m))).toEqual([
        [IN_SESSION, ['lean']],
        expect.arrayContaining([IN_SESSION]),
      ]);
    });

    it('rejects NOT_FOUND and deletes nothing when no release has the id', async () => {
      answers(releases.findOne, null);

      await expect(ReleaseRepository.delete(RELEASE_ID)).rejects.toMatchObject(NOT_FOUND);
      expect(Object.values(fakes).flatMap((fake) => fake.deleteMany.mock.calls)).toEqual([]);
    });

    it('deletes every row keyed to the release, then the release by the delete rules', async () => {
      await ReleaseRepository.delete(RELEASE_ID);

      const own = [fakes.downloadEvent, fakes.releaseUrl, fakes.image, credits];
      expect(own.map((fake) => fake.deleteMany.mock.calls)).toEqual(Array(4).fill([[byRelease]]));
      expect(own.map((fake) => chainOf(fake.deleteMany))).toEqual(Array(4).fill([IN_SESSION]));
      const lastOf = (fake: { deleteMany: { mock: { invocationCallOrder: number[] } } }): number =>
        Math.max(...fake.deleteMany.mock.invocationCallOrder);
      expect(releases.deleteMany.mock.calls).toEqual([[{ _id: { $in: [RELEASE_ID] } }]]);
      expect(lastOf(releases)).toBeGreaterThan(Math.max(...own.map(lastOf)));
      expect(fakes.featuredArtist.updateMany.mock.calls).toContainEqual([
        { releaseId: { $in: [RELEASE_ID] } },
        { $set: { releaseId: null } },
      ]);
    });
  });
});
