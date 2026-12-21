/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import {
  countRows,
  deleteRows,
  ensureUniqueIndex,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import { keysOf } from '@/test-utils/contract-db/graph-shape';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ReleaseDigitalFormatRepository } from './release-digital-format-repository';

// Contract: digital formats on a real MongoDB, as the format admin, the
// upload service and the download gate use them. Reads carry the files in
// track order and leave a withdrawn format out unless asked; a withdrawal
// keeps the key until a hard delete, which takes the tracks with it and
// clears a spotlight's link. Track replacement has its own contract
// (release-digital-format-tracks). Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const repository = new ReleaseDigitalFormatRepository();
const WITHDRAWN = new Date('2026-02-01T00:00:00.000Z');
const LATER = new Date('2026-03-01T00:00:00.000Z');
const FORMAT_KEYS = (
  'checksum createdAt deletedAt fileName fileSize formatType id mimeType releaseId s3Key ' +
  'totalFileSize trackCount updatedAt uploadedAt'
).split(' ');

/** A release holding an active FLAC with tracks 1 and 2 and a withdrawn MP3. */
const seedRelease = async () => {
  const releaseId = await seed('release');
  const flac = await seed('releaseDigitalFormat', {
    releaseId,
    formatType: 'FLAC',
    s3Key: `${prefix}${releaseId}/flac.zip`,
  });
  const mp3 = await seed('releaseDigitalFormat', {
    releaseId,
    formatType: 'MP3_320KBPS',
    deletedAt: WITHDRAWN,
  });
  const second = await seed('releaseDigitalFormatFile', {
    formatId: flac,
    trackNumber: 2,
    fileSize: BigInt(2 ** 40),
  });
  const first = await seed('releaseDigitalFormatFile', {
    formatId: flac,
    trackNumber: 1,
    fileSize: BigInt(5),
  });
  return { releaseId, flac, mp3, first, second };
};

beforeAll(async () => {
  await ensureUniqueIndex(
    'releaseDigitalFormat',
    ['releaseId', 'formatType'],
    'ReleaseDigitalFormat_releaseId_formatType_key'
  );
});

afterAll(async () => {
  await removeSeeded();
});

describe('ReleaseDigitalFormatRepository (Docker Mongo contract)', () => {
  it('creates a format on a stored release, once per type', async () => {
    const releaseId = await seed('release');

    const created = await repository.create({
      release: { connect: { id: releaseId } },
      formatType: 'WAV',
      s3Key: `${prefix}${releaseId}/wav`,
      fileName: 'all.wav',
      fileSize: BigInt(2 ** 40),
      mimeType: 'audio/wav',
      uploadedAt: LATER,
    });
    await deleteRows('releaseDigitalFormat', { id: created.id });

    expect([
      keysOf(created),
      created.releaseId,
      created.fileSize,
      created.trackCount,
      created.deletedAt,
    ]).toEqual([FORMAT_KEYS, releaseId, BigInt(2 ** 40), 0, null]);
  });

  it('refuses a second format of a type, and a format on a release not stored', async () => {
    const { releaseId } = await seedRelease();

    await expect(
      repository.create({ release: { connect: { id: releaseId } }, formatType: 'FLAC' })
    ).rejects.toMatchObject({ code: 'DUPLICATE' });
    await expect(
      repository.create({
        release: { connect: { id: new ObjectId().toHexString() } },
        formatType: 'FLAC',
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await countRows('releaseDigitalFormat', { releaseId })).toBe(2);
  });

  it('reads one format with its files in track order, never a withdrawn one', async () => {
    const { releaseId, flac, first, second } = await seedRelease();

    const found = await repository.findByReleaseAndFormat(releaseId, 'FLAC');

    expect({
      id: found?.id,
      files: found?.files.map(({ id, fileSize }) => [id, fileSize]),
      withdrawn: await repository.findByReleaseAndFormat(releaseId, 'MP3_320KBPS'),
      none: await repository.findByReleaseAndFormat(releaseId, 'WAV'),
      active: keysOf((await repository.findActiveByReleaseAndFormat(releaseId, 'FLAC')) ?? {}),
      activeWithdrawn: await repository.findActiveByReleaseAndFormat(releaseId, 'MP3_320KBPS'),
    }).toEqual({
      id: flac,
      files: [
        [first, BigInt(5)],
        [second, BigInt(2 ** 40)],
      ],
      withdrawn: null,
      none: null,
      active: FORMAT_KEYS,
      activeWithdrawn: null,
    });
  });

  it('reads a release’s active formats, or all of them, with their files', async () => {
    const { releaseId, flac, mp3, first, second } = await seedRelease();
    const summary = (formats: Array<{ id: string; files: Array<{ id: string }> }>) =>
      formats.map(({ id, files }) => [id, files.map((file) => file.id)]);

    expect({
      active: summary(await repository.findAllByRelease(releaseId)),
      all: summary(await repository.findAllByReleaseIncludingWithdrawn(releaseId)),
      none: await repository.findAllByRelease(new ObjectId().toHexString()),
    }).toEqual({
      active: [[flac, [first, second]]],
      all: [
        [flac, [first, second]],
        [mp3, []],
      ],
      none: [],
    });
  });

  it('withdraws a format keeping its key, restores it, and moves its key', async () => {
    const { releaseId } = await seedRelease();

    const withdrawn = await repository.softDelete(releaseId, 'FLAC');
    const restored = await repository.restore(releaseId, 'FLAC');
    const moved = await repository.updateS3Key(releaseId, 'FLAC', `${prefix}moved`);

    expect([
      withdrawn.deletedAt instanceof Date,
      withdrawn.s3Key,
      restored.deletedAt,
      moved.s3Key,
    ]).toEqual([true, `${prefix}${releaseId}/flac.zip`, null, `${prefix}moved`]);
    await expect(repository.updateS3Key(releaseId, 'WAV', 'x')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('hard-deletes a format with its tracks, clearing a spotlight’s link to it', async () => {
    const { releaseId, flac } = await seedRelease();
    const spotlight = await seed('featuredArtist', { digitalFormatId: flac, releaseId });

    const deleted = await repository.hardDelete(releaseId, 'FLAC');

    expect({
      deleted: deleted.id,
      formats: await countRows('releaseDigitalFormat', { id: flac }),
      files: await countRows('releaseDigitalFormatFile', { formatId: flac }),
      spotlight: await readRow('featuredArtist', spotlight, ['digitalFormatId', 'releaseId']),
    }).toEqual({
      deleted: flac,
      formats: 0,
      files: 0,
      spotlight: { digitalFormatId: null, releaseId },
    });
  });

  it('finds the formats withdrawn before a date', async () => {
    const { mp3, flac } = await seedRelease();
    const mine = async (date: Date): Promise<string[]> =>
      (await repository.findExpiredDeleted(date))
        .map(({ id }) => id)
        .filter((id) => [mp3, flac].includes(id));

    expect([await mine(LATER), await mine(WITHDRAWN)]).toEqual([[mp3], []]);
  });

  it('recounts a format’s tracks and their total size', async () => {
    const { flac, mp3 } = await seedRelease();

    const counted = await repository.updateTrackCounts(flac);
    const empty = await repository.updateTrackCounts(mp3);

    expect([
      counted.trackCount,
      counted.totalFileSize,
      empty.trackCount,
      empty.totalFileSize,
    ]).toEqual([2, BigInt(2 ** 40) + BigInt(5), 0, BigInt(0)]);
  });

  it('answers which keys a format or a track holds, withdrawn formats included', async () => {
    const releaseId = await seed('release');
    const keys = ['format', 'withdrawn', 'track', 'free'].map(
      (name) => `${prefix}${releaseId}/${name}`
    );
    const [formatKey, withdrawnKey, trackKey, freeKey] = keys;
    const formatId = await seed('releaseDigitalFormat', {
      releaseId,
      formatType: 'FLAC',
      s3Key: formatKey,
    });
    await seed('releaseDigitalFormat', {
      releaseId,
      formatType: 'WAV',
      s3Key: withdrawnKey,
      deletedAt: WITHDRAWN,
    });
    await seed('releaseDigitalFormatFile', { formatId, s3Key: trackKey });
    await seed('releaseDigitalFormatFile', { formatId, trackNumber: 2, s3Key: trackKey });

    const referenced = await repository.findReferencedS3Keys([...keys, freeKey]);

    expect([[...referenced].sort(), await repository.findReferencedS3Keys([])]).toEqual([
      [formatKey, trackKey, withdrawnKey].sort(),
      [],
    ]);
  });
});
