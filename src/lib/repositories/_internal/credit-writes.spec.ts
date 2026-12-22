/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CreditDecisionError } from '@/lib/types/domain/errors';
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { awaitingConfirmationGate } from './artist-filter';
import { addCredits, publishConfirmedCredits, syncCredits } from './credit-writes';

import type { ClientSession } from 'mongoose';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const fakes = { artist: fakeModel(), artistRelease: fakeModel(), artistBioImage: fakeModel() };
const { artist: artists, artistRelease: credits, artistBioImage: bioImages } = fakes;
const NOW = new Date('2026-10-04T12:00:00.000Z');
// Safe: the helpers only hand the session on to the fakes.
const session = { id: 'credit-session' } as unknown as ClientSession;
const IN_SESSION = ['session', session];
const RELEASE = 'release-1';

describe('credit writes', () => {
  beforeEach(() => useFakeModels(fakes));

  describe('addCredits', () => {
    it('creates one credit per artist in the given order, in the transaction', async () => {
      await addCredits(RELEASE, ['artist-b', 'artist-a'], session);

      expect(credits.insertMany.mock.calls).toEqual([
        [
          [
            { artistId: 'artist-b', releaseId: RELEASE, position: 0 },
            { artistId: 'artist-a', releaseId: RELEASE, position: 1 },
          ],
          { session },
        ],
      ]);
    });

    it('writes nothing for an empty artist list', async () => {
      await addCredits(RELEASE, [], session);

      expect(credits.insertMany.mock.calls).toEqual([]);
    });
  });

  describe('syncCredits', () => {
    // The list's order is the credit order: every wanted credit is upserted
    // with its index as position, so moving an artist to the front makes it
    // the album artist, and credits no longer listed are dropped.
    it('drops unlisted credits, then stamps each listed one with its position', async () => {
      const dropping = fakeQuery({ deletedCount: 1 });
      const stamping = fakeQuery({ matchedCount: 1 });
      credits.deleteMany.mockReturnValueOnce(dropping);
      credits.updateOne.mockReturnValue(stamping);

      await syncCredits(RELEASE, ['artist-c', 'artist-b'], session);

      expect({
        dropped: credits.deleteMany.mock.calls,
        stamped: credits.updateOne.mock.calls,
        chains: [dropping.chain, stamping.chain],
      }).toEqual({
        dropped: [[{ releaseId: RELEASE, artistId: { $nin: ['artist-c', 'artist-b'] } }]],
        stamped: [
          [
            { artistId: 'artist-c', releaseId: RELEASE },
            { $set: { position: 0 } },
            { upsert: true },
          ],
          [
            { artistId: 'artist-b', releaseId: RELEASE },
            { $set: { position: 1 } },
            { upsert: true },
          ],
        ],
        chains: [[IN_SESSION], [IN_SESSION, IN_SESSION]],
      });
    });

    it('drops every credit when the list is empty', async () => {
      credits.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await syncCredits(RELEASE, [], session);

      expect([credits.deleteMany.mock.calls, credits.updateOne.mock.calls]).toEqual([
        [[{ releaseId: RELEASE, artistId: { $nin: [] } }]],
        [],
      ]);
    });
  });

  describe('publishConfirmedCredits', () => {
    const publication = {
      decisions: { publishArtistIds: ['artist-1'], keepHiddenArtistIds: ['artist-2'] },
      publishedBy: 'admin-1',
      now: NOW,
    };

    /** Credit these artists, all awaiting confirmation, with a display image each. */
    const awaiting = (...stored: Array<[id: string, displayName: string]>) => {
      const queries = {
        credited: fakeQuery(stored.map(([id]) => id)),
        artists: fakeQuery(stored.map(([_id, displayName]) => ({ _id, slug: _id, displayName }))),
        // A chosen display image: publishing needs one (ADR-0019).
        images: fakeQuery(stored.map(([artistId]) => ({ artistId, displayOrder: 0, alt: 'x' }))),
      };
      credits.distinct.mockReturnValueOnce(queries.credited);
      artists.find.mockReturnValueOnce(queries.artists);
      bioImages.find.mockReturnValueOnce(queries.images);
      return queries;
    };

    it('checks the decisions against the credits the release stores, in the transaction', async () => {
      const read = awaiting(['artist-1', 'Ada']);
      artists.updateMany.mockReturnValueOnce(fakeQuery({ modifiedCount: 1 }));

      await publishConfirmedCredits(RELEASE, publication, session);

      expect([credits.distinct.mock.calls, artists.find.mock.calls[0]?.[0]]).toEqual([
        [['artistId', { releaseId: RELEASE }]],
        { _id: { $in: ['artist-1'] }, ...awaitingConfirmationGate },
      ]);
      expect([read.credited.chain, read.artists.chain, read.images.chain]).toEqual([
        [IN_SESSION],
        [IN_SESSION, ['lean']],
        [['sort', { sortOrder: 1 }], IN_SESSION, ['lean']],
      ]);
    });

    it('refuses an undecided credit, naming the artist, and publishes nothing', async () => {
      awaiting(['artist-1', 'Ada'], ['artist-3', 'Bea']);

      const write = publishConfirmedCredits(RELEASE, publication, session);

      await expect(write).rejects.toThrow(CreditDecisionError);
      await expect(write).rejects.toThrow('Bea');
      expect(artists.updateMany.mock.calls).toEqual([]);
    });

    it('stamps only the confirmed artists still awaiting confirmation, and counts them', async () => {
      awaiting(['artist-1', 'Ada']);
      const stamping = fakeQuery({ modifiedCount: 1 });
      artists.updateMany.mockReturnValueOnce(stamping);

      expect(await publishConfirmedCredits(RELEASE, publication, session)).toBe(1);
      expect([artists.updateMany.mock.calls, stamping.chain]).toEqual([
        [
          [
            { _id: { $in: ['artist-1'] }, ...awaitingConfirmationGate },
            { $set: { publishedOn: NOW, publishedBy: 'admin-1' } },
          ],
        ],
        [IN_SESSION],
      ]);
    });

    it('refuses to publish an artist the release does not credit', async () => {
      awaiting(['artist-2', 'Hidden']);

      await expect(publishConfirmedCredits(RELEASE, publication, session)).rejects.toThrow(
        CreditDecisionError
      );
      expect(artists.updateMany.mock.calls).toEqual([]);
    });

    it('writes nothing when no artist was confirmed', async () => {
      // With nobody credited, no artist is read.
      credits.distinct.mockReturnValueOnce(fakeQuery([]));

      const count = await publishConfirmedCredits(
        RELEASE,
        { ...publication, decisions: { publishArtistIds: [], keepHiddenArtistIds: [] } },
        session
      );

      expect({ count, calls: artists.updateMany.mock.calls }).toEqual({ count: 0, calls: [] });
    });
  });
});
