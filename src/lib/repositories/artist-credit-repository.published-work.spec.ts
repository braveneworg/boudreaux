/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { listedRelease } from './_internal/visibility';
import { ArtistCreditRepository } from './artist-credit-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The reads behind an artist's credited work: the releases it is credited on
// with each one's first credit, and the tour dates it headlines.

const oid = (n: number): Types.ObjectId => new Types.ObjectId(n.toString(16).padStart(24, '0'));
const hex = (n: number): string => oid(n).toHexString();
const ARTIST = 1;
const OTHER_ARTIST = 9;

const credits = fakeModel();
const releases = fakeModel();
const headliners = fakeModel();
const tourDates = fakeModel();
const tours = fakeModel();

/** The artist's credits, one per release id, in stored order. */
const creditedOn = (...releaseIds: number[]): void => {
  credits.find.mockReturnValueOnce(
    fakeQuery(releaseIds.map((id) => ({ _id: oid(100 + id), releaseId: oid(id) })))
  );
};

/** The first credit of each release, as the credit-ordered read returns them. */
const firstCredits = (
  byRelease: Array<[release: number, artist: number]>
): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(
    byRelease.map(([release, artist]) => ({
      _id: oid(200 + release),
      releaseId: oid(release),
      artistId: oid(artist),
    }))
  );
  credits.find.mockReturnValueOnce(query);
  return query;
};

const storedReleases = (...titled: Array<[id: number, title: string]>): void => {
  releases.find.mockReturnValueOnce(
    fakeQuery(titled.map(([id, title]) => ({ _id: oid(id), title })))
  );
};

describe('ArtistCreditRepository credited work', () => {
  beforeEach(() => {
    useFakeModels({
      artistRelease: credits,
      release: releases,
      tourDateHeadliner: headliners,
      tourDate: tourDates,
      tour: tours,
    });
    credits.find.mockImplementation(() => fakeQuery([]));
    releases.find.mockImplementation(() => fakeQuery([]));
    headliners.find.mockImplementation(() => fakeQuery([]));
    tourDates.find.mockImplementation(() => fakeQuery([]));
    tours.find.mockImplementation(() => fakeQuery([]));
  });

  describe('findPublishedWorkCreditedTo', () => {
    it('reads the listed releases the artist is credited on', async () => {
      creditedOn(3);

      await ArtistCreditRepository.findPublishedWorkCreditedTo(hex(ARTIST));

      expect(credits.find.mock.calls[0]).toEqual([
        { artistId: hex(ARTIST) },
        { _id: 1, releaseId: 1 },
      ]);
      expect(releases.find.mock.calls).toEqual([
        [
          { _id: { $in: [hex(3)] }, ...listedRelease.filter },
          { _id: 1, title: 1 },
        ],
      ]);
    });

    it('reads the tour dates the artist headlines', async () => {
      headliners.find.mockReturnValueOnce(fakeQuery([{ _id: oid(50), tourDateId: oid(60) }]));
      tourDates.find.mockReturnValueOnce(
        fakeQuery([{ _id: oid(60), startDate: new Date(0), tourId: oid(70) }])
      );

      await ArtistCreditRepository.findPublishedWorkCreditedTo(hex(ARTIST));

      expect([
        headliners.find.mock.calls,
        tourDates.find.mock.calls,
        tours.find.mock.calls,
      ]).toEqual([
        [[{ artistId: hex(ARTIST) }, { _id: 1, tourDateId: 1 }]],
        [[{ _id: { $in: [hex(60)] } }, { _id: 1, startDate: 1, tourId: 1 }]],
        [[{ _id: { $in: [hex(70)] } }, { _id: 1, title: 1 }]],
      ]);
    });

    it('returns the releases and tour dates flattened', async () => {
      const startDate = new Date('2026-11-01T00:00:00.000Z');
      creditedOn(3);
      storedReleases([3, 'Broken Bone Ballads']);
      firstCredits([[3, OTHER_ARTIST]]);
      headliners.find.mockReturnValueOnce(fakeQuery([{ _id: oid(50), tourDateId: oid(60) }]));
      tourDates.find.mockReturnValueOnce(fakeQuery([{ _id: oid(60), startDate, tourId: oid(70) }]));
      tours.find.mockReturnValueOnce(fakeQuery([{ _id: oid(70), title: 'Fall Tour' }]));

      const work = await ArtistCreditRepository.findPublishedWorkCreditedTo(hex(ARTIST));

      expect(work).toEqual({
        releases: [{ id: hex(3), title: 'Broken Bone Ballads', leavesNoByline: false }],
        tourDates: [{ id: hex(60), startDate, tourId: hex(70), tourTitle: 'Fall Tour' }],
      });
    });

    // The album artist is the first credit in stored order; hiding it leaves
    // the release with no byline (ADR-0015), which the warning says.
    it('marks the releases the artist leads as left without a byline', async () => {
      creditedOn(3, 4);
      storedReleases([3, 'Led'], [4, 'Guest']);
      firstCredits([
        [3, ARTIST],
        [4, OTHER_ARTIST],
      ]);

      const { releases: work } = await ArtistCreditRepository.findPublishedWorkCreditedTo(
        hex(ARTIST)
      );

      expect(work).toEqual([
        { id: hex(3), title: 'Led', leavesNoByline: true },
        { id: hex(4), title: 'Guest', leavesNoByline: false },
      ]);
    });
  });

  describe('findReleasesLedBy', () => {
    it('reads each credited release with its first credit in stored order', async () => {
      creditedOn(3);
      const ordered = firstCredits([]);

      await ArtistCreditRepository.findReleasesLedBy(hex(ARTIST));

      expect(releases.find.mock.calls).toEqual([
        [{ _id: { $in: [hex(3)] } }, { _id: 1, title: 1 }],
      ]);
      expect(credits.find.mock.calls[1]).toEqual([
        { releaseId: { $in: [hex(3)] } },
        { _id: 1, releaseId: 1, artistId: 1 },
      ]);
      expect(ordered.chain).toEqual([['sort', { position: 1, _id: 1 }], ['lean']]);
    });

    it('returns only the releases whose first credit is the artist', async () => {
      creditedOn(3, 4);
      storedReleases([3, 'Led'], [4, 'Featured on']);
      firstCredits([
        [3, ARTIST],
        [4, OTHER_ARTIST],
      ]);

      const led = await ArtistCreditRepository.findReleasesLedBy(hex(ARTIST));

      expect(led).toEqual([{ id: hex(3), title: 'Led' }]);
    });
  });
});
