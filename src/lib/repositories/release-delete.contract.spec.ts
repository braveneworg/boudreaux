/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomBytes, randomUUID } from 'node:crypto';

import { DataError } from '@/lib/types/domain/errors';
import type { ReleaseForDeletion } from '@/lib/types/domain/release';
import {
  countRows,
  deleteRows,
  findRowIds,
  insertRow,
  insertRows,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import {
  withFailingTransactionStep,
  type ReadRowIds,
} from '@/test-utils/contract-db/library-transactions';

import { ReleaseRepository } from './release-repository';

// Contract: a release delete removes the release and every row keyed to it in
// one MongoDB transaction, and keeps the credited artists and the featured
// artist that pointed at it. A failure at its last step leaves every row as
// it was. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const EARLIER = new Date('2026-01-01T00:00:00.000Z');
const FORMAT_TYPES = ['MP3_320KBPS', 'FLAC'];
const TRACK_NUMBERS = [1, 2];
const INJECTED = new Error(`${prefix}injected failure of the final release delete`);

type Label = 'deleted' | 'sibling' | 'failed';

/** The ids of the rows of one release, per model, sorted. */
interface ReleaseRows {
  release: string[];
  formats: string[];
  files: string[];
  purchases: string[];
  downloads: string[];
  events: string[];
  releaseUrls: string[];
  images: string[];
  credits: string[];
}

const SEEDED_COUNTS: Record<keyof ReleaseRows, number> = {
  release: 1,
  formats: 2,
  files: 4,
  purchases: 1,
  downloads: 1,
  events: 1,
  releaseUrls: 1,
  images: 1,
  credits: 2,
};

const noRows = (): ReleaseRows => ({
  release: [],
  formats: [],
  files: [],
  purchases: [],
  downloads: [],
  events: [],
  releaseUrls: [],
  images: [],
  credits: [],
});

const releaseIds: string[] = [];
const artistIds: string[] = [];
const releaseOf: Record<Label, string> = { deleted: '', sibling: '', failed: '' };
const seeded: Record<Label, ReleaseRows> = {
  deleted: noRows(),
  sibling: noRows(),
  failed: noRows(),
};
const remaining: Record<Label, ReleaseRows> = {
  deleted: noRows(),
  sibling: noRows(),
  failed: noRows(),
};
const outcome: Record<'deleted' | 'failed' | 'missing', unknown> = {
  deleted: null,
  failed: null,
  missing: null,
};
let userId = '';
let featuredArtistId = '';
let deletedView: ReleaseForDeletion | null = null;
/** C's rows as its own transaction saw them when the final step failed. */
let seenAtFailure: ReleaseRows = noRows();

const s3KeyOf = (label: Label, formatType: string, trackNumber: number): string =>
  `${prefix}${label}/${formatType}/${trackNumber}`;

/** Run a write and keep what it threw, or null when it went through. */
const errorOf = async (write: () => Promise<unknown>): Promise<unknown> => {
  try {
    await write();
    return null;
  } catch (error) {
    return error;
  }
};

const seedRelease = async (label: Label): Promise<string> => {
  const id = await insertRow('release', {
    title: `${prefix}${label}`,
    releasedOn: EARLIER,
    coverArt: `https://cdn.example.com/${prefix}${label}/cover.webp`,
  });
  releaseIds.push(id);
  for (const formatType of FORMAT_TYPES) {
    const formatId = await insertRow('releaseDigitalFormat', { releaseId: id, formatType });
    await insertRows(
      'releaseDigitalFormatFile',
      TRACK_NUMBERS.map((trackNumber) => ({
        formatId,
        trackNumber,
        s3Key: s3KeyOf(label, formatType, trackNumber),
        fileName: `${trackNumber}.audio`,
        fileSize: BigInt(1024),
        mimeType: 'audio/mpeg',
      }))
    );
  }
  await insertRow('releasePurchase', {
    userId,
    releaseId: id,
    amountPaid: 500,
    stripePaymentIntentId: `${prefix}${label}`,
  });
  await insertRow('releaseDownload', { userId, releaseId: id, downloadCount: 1 });
  await insertRow('downloadEvent', { userId, releaseId: id, formatType: 'FLAC', success: true });
  const urlId = await insertRow('url', { platform: 'BANDCAMP', url: `${prefix}${label}` });
  await insertRow('releaseUrl', { releaseId: id, urlId });
  await insertRow('image', {
    releaseId: id,
    src: `https://cdn.example.com/${prefix}${label}/image.webp`,
  });
  await insertRows(
    'artistRelease',
    artistIds.map((artistId, position) => ({ artistId, releaseId: id, position }))
  );
  return id;
};

/** Read one release's rows; files are found by the formats it was seeded with. */
const rowsOf = async (
  readRowIds: ReadRowIds,
  releaseId: string,
  formatIds: string[]
): Promise<ReleaseRows> => ({
  release: await readRowIds('release', { id: releaseId }),
  formats: await readRowIds('releaseDigitalFormat', { releaseId }),
  files: await readRowIds('releaseDigitalFormatFile', { formatId: formatIds }),
  purchases: await readRowIds('releasePurchase', { releaseId }),
  downloads: await readRowIds('releaseDownload', { releaseId }),
  events: await readRowIds('downloadEvent', { releaseId }),
  releaseUrls: await readRowIds('releaseUrl', { releaseId }),
  images: await readRowIds('image', { releaseId }),
  credits: await readRowIds('artistRelease', { releaseId }),
});

/** Read a seeded release's rows, finding its files by its formats. */
const seededRowsOf = async (releaseId: string): Promise<ReleaseRows> =>
  rowsOf(findRowIds, releaseId, await findRowIds('releaseDigitalFormat', { releaseId }));

// Every row is seeded, and every write is run, here: the tests run shuffled
// and only read.
beforeAll(async () => {
  userId = await insertRow('user', { email: `${prefix}buyer@example.com` });
  for (const label of ['lead', 'guest']) {
    const id = await insertRow('artist', {
      firstName: prefix,
      surname: label,
      slug: `${prefix}${label}`,
    });
    artistIds.push(id);
  }
  releaseOf.deleted = await seedRelease('deleted');
  releaseOf.sibling = await seedRelease('sibling');
  releaseOf.failed = await seedRelease('failed');
  featuredArtistId = await insertRow('featuredArtist', {
    displayName: `${prefix}featured`,
    releaseId: releaseOf.deleted,
  });

  seeded.deleted = await seededRowsOf(releaseOf.deleted);
  seeded.sibling = await seededRowsOf(releaseOf.sibling);
  seeded.failed = await seededRowsOf(releaseOf.failed);

  outcome.deleted = await errorOf(async () => {
    deletedView = await ReleaseRepository.delete(releaseOf.deleted);
  });

  // The last step reads the release's rows through its own transaction before
  // it fails, which shows the failure comes after every child step has written.
  outcome.failed = await withFailingTransactionStep(
    {
      model: 'release',
      operation: 'delete',
      error: INJECTED,
      beforeFailing: async ({ readRowIds }) => {
        seenAtFailure = await rowsOf(readRowIds, releaseOf.failed, seeded.failed.formats);
      },
    },
    () => errorOf(() => ReleaseRepository.delete(releaseOf.failed))
  );

  outcome.missing = await errorOf(() => ReleaseRepository.delete(randomBytes(12).toString('hex')));

  remaining.deleted = await rowsOf(findRowIds, releaseOf.deleted, seeded.deleted.formats);
  remaining.sibling = await rowsOf(findRowIds, releaseOf.sibling, seeded.sibling.formats);
  remaining.failed = await rowsOf(findRowIds, releaseOf.failed, seeded.failed.formats);
});

afterAll(async () => {
  const formatIds = await findRowIds('releaseDigitalFormat', { releaseId: releaseIds });
  await deleteRows('releaseDigitalFormatFile', { formatId: formatIds });
  await deleteRows('releaseDigitalFormat', { releaseId: releaseIds });
  await deleteRows('releasePurchase', { releaseId: releaseIds });
  await deleteRows('releaseDownload', { releaseId: releaseIds });
  await deleteRows('downloadEvent', { releaseId: releaseIds });
  await deleteRows('releaseUrl', { releaseId: releaseIds });
  await deleteRows('url', { url: { startsWith: prefix } });
  await deleteRows('image', { releaseId: releaseIds });
  await deleteRows('artistRelease', { releaseId: releaseIds });
  await deleteRows('featuredArtist', { displayName: { startsWith: prefix } });
  await deleteRows('release', { id: releaseIds });
  await deleteRows('artist', { id: artistIds });
  await deleteRows('user', { email: { startsWith: prefix } });
});

describe('a release delete (Docker Mongo contract)', () => {
  it('is run on releases seeded with every kind of row', () => {
    const counts = (rows: ReleaseRows) =>
      Object.fromEntries(Object.entries(rows).map(([kind, ids]) => [kind, ids.length]));

    expect([counts(seeded.deleted), counts(seeded.sibling), counts(seeded.failed)]).toEqual([
      SEEDED_COUNTS,
      SEEDED_COUNTS,
      SEEDED_COUNTS,
    ]);
  });

  describe('that goes through', () => {
    it('removes the release and every row keyed to its id', () => {
      const { files: _files, ...keyed } = remaining.deleted;

      expect({ outcome: outcome.deleted, keyed }).toEqual({
        outcome: null,
        keyed: {
          release: [],
          formats: [],
          purchases: [],
          downloads: [],
          events: [],
          releaseUrls: [],
          images: [],
          credits: [],
        },
      });
    });

    it("removes its formats' files", () => {
      expect(remaining.deleted.files).toEqual([]);
    });

    it('keeps the credited artists, and the featured artist without the release', async () => {
      const artists = await countRows('artist', { id: artistIds });
      const featured = await readRow('featuredArtist', featuredArtistId, ['releaseId']);

      expect({ artists, featured }).toEqual({ artists: 2, featured: { releaseId: null } });
    });

    it('leaves every row of a sibling release in place', () => {
      expect(remaining.sibling).toEqual(seeded.sibling);
    });

    it("returns its files' S3 keys and its images", () => {
      expect({
        s3Keys: deletedView?.digitalFormats
          .flatMap(({ files }) => files.map(({ s3Key }) => s3Key))
          .sort(),
        images: deletedView?.images.map(({ id }) => id).sort(),
      }).toEqual({
        s3Keys: FORMAT_TYPES.flatMap((formatType) =>
          TRACK_NUMBERS.map((trackNumber) => s3KeyOf('deleted', formatType, trackNumber))
        ).sort(),
        images: seeded.deleted.images,
      });
    });
  });

  describe('that fails at its final step', () => {
    it('rejects with that failure after every child step has written', () => {
      expect({
        cause: outcome.failed instanceof DataError ? outcome.failed.cause : outcome.failed,
        seenAtFailure,
      }).toEqual({
        cause: INJECTED,
        seenAtFailure: { ...noRows(), release: seeded.failed.release },
      });
    });

    it('leaves every row of the release as it was seeded', () => {
      expect(remaining.failed).toEqual(seeded.failed);
    });
  });

  describe('of a well-formed id that names no release', () => {
    it('rejects with a NOT_FOUND DataError', () => {
      expect(outcome.missing).toBeInstanceOf(DataError);
      expect(outcome.missing).toMatchObject({ code: 'NOT_FOUND' });
    });
  });
});
