/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import {
  countRows,
  deleteRows,
  ensureUniqueIndex,
  findRows,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ProducerRepository } from './producer-repository';
import { VideoArtistRepository } from './video-artist-repository';

// Contract: who a video credits, artists and producers, and the producers
// themselves, on a real MongoDB. Each test credits a video of its own. What
// a failed replace leaves behind is `video-rollback`'s. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const word = randomUUID();
const { seed, removeSeeded } = sampleSeeder(prefix);
const admin = new ObjectId().toHexString();
const ids: Record<string, string> = {};
const videoIds: string[] = [];

/** A video to credit; the credits a repository stored go by its id. */
const storeVideo = async (): Promise<string> => {
  const id = await seed('video');
  videoIds.push(id);
  return id;
};

beforeAll(async () => {
  await ensureUniqueIndex(
    'videoArtist',
    ['videoId', 'artistId'],
    'VideoArtist_videoId_artistId_key'
  );
  await ensureUniqueIndex('producer', ['name'], 'Producer_name_key');
  ids.lead = await seed('artist', { firstName: 'Francisco', surname: 'Ramos', displayName: 'C' });
  ids.guest = await seed('artist', { firstName: 'G', surname: 'Uest' });
  ids.second = await seed('producer', { name: `${prefix}b ${word}` });
  ids.first = await seed('producer', { name: `${prefix}a ${word.toUpperCase()}` });
  ids.third = await seed('producer', { name: `${prefix}c ${word}` });
});

afterAll(async () => {
  await deleteRows('videoArtist', { videoId: videoIds });
  await deleteRows('videoProducer', { videoId: videoIds });
  await deleteRows('producer', { name: { startsWith: prefix } });
  await removeSeeded();
});

describe('VideoArtistRepository (Docker Mongo contract)', () => {
  it('replaces the credits, reading them in order with each identity', async () => {
    const videoId = await storeVideo();
    await seed('videoArtist', { videoId, artistId: ids.guest });

    await VideoArtistRepository.replaceForVideo(videoId, [
      { artistId: ids.lead, role: 'FEATURED', sortOrder: 1 },
      { artistId: ids.guest, role: 'PRIMARY', sortOrder: 0 },
    ]);

    const none = { displayName: null, middleName: null, akaNames: null, bornOn: null };
    expect(await VideoArtistRepository.findByVideoId(videoId)).toEqual([
      {
        artistId: ids.guest,
        role: 'PRIMARY',
        sortOrder: 0,
        artist: { ...none, firstName: 'G', surname: 'Uest' },
      },
      {
        artistId: ids.lead,
        role: 'FEATURED',
        sortOrder: 1,
        artist: { ...none, firstName: 'Francisco', surname: 'Ramos', displayName: 'C' },
      },
    ]);
  });

  it('clears the credits of one video only', async () => {
    const [videoId, otherId] = [await storeVideo(), await storeVideo()];
    await seed('videoArtist', { videoId, artistId: ids.lead });
    await seed('videoArtist', { videoId: otherId, artistId: ids.lead });

    await VideoArtistRepository.replaceForVideo(videoId, []);
    await VideoArtistRepository.deleteByVideoId(videoId);

    expect(await VideoArtistRepository.findByVideoId(videoId)).toEqual([]);
    expect(await countRows('videoArtist', { videoId: otherId })).toBe(1);
  });

  it('refuses to credit an artist twice, keeping the old credits', async () => {
    const videoId = await storeVideo();
    await seed('videoArtist', { videoId, artistId: ids.lead });
    const twice = [0, 1].map((sortOrder) => ({
      artistId: ids.guest,
      role: 'PRIMARY' as const,
      sortOrder,
    }));

    await expect(VideoArtistRepository.replaceForVideo(videoId, twice)).rejects.toMatchObject({
      code: 'DUPLICATE',
    });
    expect(await findRows('videoArtist', { videoId }, ['artistId'])).toEqual([
      { artistId: ids.lead },
    ]);
  });
});

describe('ProducerRepository (Docker Mongo contract)', () => {
  it('searches names by part, in name order, at most as many as asked', async () => {
    expect(await ProducerRepository.search(word, 2)).toEqual([
      { id: ids.first, name: `${prefix}a ${word.toUpperCase()}` },
      { id: ids.second, name: `${prefix}b ${word}` },
    ]);
    expect(await ProducerRepository.search(word, 0)).toEqual([]);
  });

  it('replaces the producers of a video, reading them in the order given', async () => {
    const videoId = await storeVideo();
    await seed('videoProducer', { videoId, producerId: ids.first });

    await ProducerRepository.replaceForVideo(videoId, [ids.third, ids.second]);
    const replaced = await ProducerRepository.findByVideoId(videoId);
    await ProducerRepository.replaceForVideo(videoId, []);

    expect(replaced).toEqual([
      { id: ids.third, name: `${prefix}c ${word}` },
      { id: ids.second, name: `${prefix}b ${word}` },
    ]);
    expect(await ProducerRepository.findByVideoId(videoId)).toEqual([]);
  });

  it('finds a producer by the whole name, whatever the case, before creating one', async () => {
    const asked = `  ${prefix}B ${word.toUpperCase()} `;

    expect(await ProducerRepository.findOrCreateByName(asked)).toEqual({
      id: ids.second,
      name: `${prefix}b ${word}`,
    });
  });

  it('creates one producer for a new name, part of a stored one or not, however many ask at once', async () => {
    const name = `${prefix}b`;

    const made = await Promise.all(
      [1, 2, 3].map(() => ProducerRepository.findOrCreateByName(` ${name} `, admin))
    );

    expect(new Set(made.map(({ id }) => id)).size).toBe(1);
    expect(await findRows('producer', { name }, ['id', 'name', 'createdBy'])).toEqual([
      { id: made[0].id, name, createdBy: admin },
    ]);
  });
});
