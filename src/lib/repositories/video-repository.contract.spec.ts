/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import type { CreateVideoData } from '@/lib/types/domain/video';
import { countRows, deleteRows } from '@/test-utils/contract-db/contract-database';
import { undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VideoRepository } from './video-repository';

// Contract: one video's reads and writes, its probe and its delete on a real
// MongoDB. Each test stores rows of its own. The listings are
// `video-listings`'s and the enrichment job `video-enrichment-job`'s. Runs
// only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const admin = new ObjectId().toHexString();
const missing = new ObjectId().toHexString();
const PAST = new Date('2026-01-01T00:00:00.000Z');
const NOT_FOUND = { code: 'NOT_FOUND' };

const details = (): CreateVideoData => ({
  title: `${prefix}created`,
  artist: 'Ceschi',
  category: 'MUSIC',
  s3Key: 'videos/a.mp4',
  fileName: 'a.mp4',
  mimeType: 'video/mp4',
});

afterAll(async () => {
  await deleteRows('video', { title: { startsWith: prefix } });
  await removeSeeded();
});

describe('VideoRepository create and find (Docker Mongo contract)', () => {
  it('creates a video, answering every field, unset ones as null', async () => {
    const created = await VideoRepository.create({
      ...details(),
      description: undefined,
      releasedOn: null,
      fileSize: BigInt(5_000_000_000),
      posterCandidates: [{ url: 'https://cdn.example.com/1.jpg', atSeconds: 1.5, score: 0.25 }],
      createdBy: admin,
    });

    expect(created).toMatchObject({
      ...details(),
      id: expect.any(String),
      description: null,
      releasedOn: null,
      fileSize: BigInt(5_000_000_000),
      posterCandidates: [{ url: 'https://cdn.example.com/1.jpg', atSeconds: 1.5, score: 0.25 }],
      publishedAt: null,
      createdBy: admin,
      updatedBy: null,
      probeData: null,
      enrichmentStatus: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(undefinedPaths(created)).toEqual([]);
    expect(await VideoRepository.findById(created.id)).toEqual(created);
  });

  it('stores a video under the id its caller chose, with no candidates by default', async () => {
    const id = new ObjectId().toHexString();

    const created = await VideoRepository.create({ ...details(), id });

    expect([created.id, created.posterCandidates]).toEqual([id, []]);
    expect(await countRows('video', { id })).toBe(1);
  });

  it('answers null for a video that is not stored', async () => {
    expect(await VideoRepository.findById(missing)).toBeNull();
  });

  it('refuses an id that is not one', async () => {
    await expect(VideoRepository.findById('nope')).rejects.toMatchObject({ name: 'DataError' });
  });
});

describe('VideoRepository update (Docker Mongo contract)', () => {
  it('writes the fields given, null included, and leaves the undefined ones', async () => {
    const id = await seed('video', {
      description: 'kept',
      publishedAt: PAST,
      updatedAt: PAST,
    });

    const updated = await VideoRepository.update(id, {
      title: `${prefix}renamed`,
      description: undefined,
      publishedAt: null,
      posterCandidates: [{ url: 'u', atSeconds: 2, score: 9 }],
    });

    expect(updated).toMatchObject({
      id,
      title: `${prefix}renamed`,
      description: 'kept',
      publishedAt: null,
      posterCandidates: [{ url: 'u', atSeconds: 2, score: 9 }],
    });
    expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    expect(await VideoRepository.findById(id)).toEqual(updated);
  });

  it('is NOT_FOUND for a video that is not stored', async () => {
    await expect(VideoRepository.update(missing, { title: 'x' })).rejects.toMatchObject(NOT_FOUND);
  });
});

describe('VideoRepository saveProbeResult (Docker Mongo contract)', () => {
  // The probe's own keys hold dots, and objects and lists may be empty.
  const probeData = {
    format: { tags: { 'com.apple.quicktime.make': 'Apple' }, empty: {}, bit_rate: '128000' },
    streams: [{ index: 0, ratio: 1.5, disposition: {} }],
    chapters: [],
    // Past 32 bits, as a long file's time base is.
    duration_ts: 5_000_000_000,
  };

  it('stores the probe of the file it read, whole', async () => {
    const id = await seed('video', { s3Key: 'videos/new.mp4', updatedAt: PAST });

    const saved = await VideoRepository.saveProbeResult(id, 'videos/new.mp4', {
      probedAt: PAST,
      probeError: null,
      frameRate: 29.97,
      width: 1920,
      probeData,
    });

    expect(saved).toBe(true);
    const probed = await VideoRepository.findById(id);
    expect(probed).toMatchObject({ probedAt: PAST, frameRate: 29.97, width: 1920, probeData });
    expect(probed?.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
  });

  it('keeps the last probe when a later one failed, and clears it with null', async () => {
    const id = await seed('video', { s3Key: 'k', probeData });
    const save = (data: object): Promise<boolean> =>
      VideoRepository.saveProbeResult(id, 'k', { probedAt: PAST, ...data });

    await save({ probeError: 'exited with 1' });
    const failed = await VideoRepository.findById(id);
    await save({ probeData: null });

    expect([failed?.probeError, failed?.probeData]).toEqual(['exited with 1', probeData]);
    expect((await VideoRepository.findById(id))?.probeData).toBeNull();
  });

  it('writes nothing for a file replaced since', async () => {
    const id = await seed('video', { s3Key: 'videos/new.mp4' });

    expect(
      await VideoRepository.saveProbeResult(id, 'videos/old.mp4', { probedAt: PAST, width: 1 })
    ).toBe(false);
    expect((await VideoRepository.findById(id))?.width).toBeNull();
  });
});

describe('VideoRepository delete (Docker Mongo contract)', () => {
  it('deletes a video with its credits and suggestions, answering it', async () => {
    const id = await seed('video');
    const artistId = await seed('artist');
    const producerId = await seed('producer');
    await seed('videoArtist', { videoId: id, artistId });
    await seed('videoProducer', { videoId: id, producerId });
    await seed('videoEnrichmentSuggestion', { videoId: id });

    const deleted = await VideoRepository.delete(id);

    expect([
      deleted.id,
      await countRows('video', { id }),
      await countRows('videoArtist', { videoId: id }),
      await countRows('videoProducer', { videoId: id }),
      await countRows('videoEnrichmentSuggestion', { videoId: id }),
      await countRows('artist', { id: artistId }),
      await countRows('producer', { id: producerId }),
    ]).toEqual([id, 0, 0, 0, 0, 1, 1]);
  });

  it('is NOT_FOUND for a video that is not stored', async () => {
    await expect(VideoRepository.delete(missing)).rejects.toMatchObject(NOT_FOUND);
  });
});
