/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { keysOf } from '@/test-utils/contract-db/graph-shape';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ReleaseDigitalFormatFileRepository } from './release-digital-format-file-repository';

// Contract: track files on a real MongoDB, as the playlist service and the
// format admin use them. Files of a format come in track order; the
// playlist graph carries each file's format and release with the credits
// in order; the title search and the download lookup see only the active
// format of the type asked for, on a listed release. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const repository = ReleaseDigitalFormatFileRepository;
// A word no other spec's titles hold, so the search sees only these files.
const word = `zq${randomUUID().replaceAll('-', '')}`;
const AT = new Date('2026-04-01T00:00:00.000Z');
const ids: Record<string, string> = {};

const track = (formatId: string, trackNumber: number, title?: string): Promise<string> =>
  seed('releaseDigitalFormatFile', {
    formatId,
    trackNumber,
    title,
    s3Key: `${prefix}${formatId}/${trackNumber}`,
  });

beforeAll(async () => {
  ids.listed = await seed('release', { title: `${prefix}listed`, publishedAt: AT });
  ids.draft = await seed('release', { title: `${prefix}draft` });
  ids.lead = await seed('artist', {
    displayName: 'Lead',
    firstName: 'Ceschi',
    surname: 'Ramos',
    publishedOn: AT,
  });
  ids.guest = await seed('artist', { displayName: 'Guest' });
  await seed('artistRelease', { artistId: ids.guest, releaseId: ids.listed, position: 1 });
  await seed('artistRelease', { artistId: ids.lead, releaseId: ids.listed, position: 0 });
  ids.mp3 = await seed('releaseDigitalFormat', {
    releaseId: ids.listed,
    formatType: 'MP3_320KBPS',
  });
  ids.flac = await seed('releaseDigitalFormat', { releaseId: ids.listed, formatType: 'FLAC' });
  ids.draftMp3 = await seed('releaseDigitalFormat', {
    releaseId: ids.draft,
    formatType: 'MP3_320KBPS',
  });
  ids.withdrawn = await seed('releaseDigitalFormat', {
    releaseId: (ids.other = await seed('release', { title: `${prefix}other`, publishedAt: AT })),
    formatType: 'MP3_320KBPS',
    deletedAt: AT,
  });
  ids.empty = await seed('releaseDigitalFormat', { releaseId: ids.draft, formatType: 'WAV' });
  ids.second = await track(ids.mp3, 2, `beta ${word.toUpperCase()}`);
  ids.first = await track(ids.mp3, 1, `Alpha ${word}`);
  ids.dotted = await track(ids.mp3, 3, `a.b ${word}`);
  ids.wildcard = await track(ids.mp3, 4, `axb ${word}`);
  ids.flacTrack = await track(ids.flac, 1, `flac ${word}`);
  ids.draftTrack = await track(ids.draftMp3, 1, `draft ${word}`);
  ids.withdrawnTrack = await track(ids.withdrawn, 1, `withdrawn ${word}`);
});

afterAll(async () => {
  await removeSeeded();
});

describe('ReleaseDigitalFormatFileRepository writes (Docker Mongo contract)', () => {
  it('creates, reads in track order, counts, and deletes a format’s files', async () => {
    const formatId = ids.empty;
    const file = (trackNumber: number) => ({
      formatId,
      trackNumber,
      s3Key: `${prefix}${formatId}/${trackNumber}.wav`,
      fileName: `${trackNumber}.wav`,
      fileSize: BigInt(2 ** 40),
      mimeType: 'audio/wav',
    });

    const two = await repository.create(file(2));
    const one = await repository.create(file(1));
    const read = {
      order: (await repository.findAllByFormatId(formatId)).map(({ trackNumber }) => trackNumber),
      byTrack: await repository.findByFormatAndTrack(formatId, 2),
      none: await repository.findByFormatAndTrack(formatId, 9),
      count: await repository.getFileCount(formatId),
      deleted: await repository.deleteById(one.id),
      left: await repository.deleteAllByFormatId(formatId),
      after: await repository.getFileCount(formatId),
    };

    expect(read).toEqual({
      order: [1, 2],
      byTrack: two,
      none: null,
      count: 2,
      deleted: one,
      left: 1,
      after: 0,
    });
    expect([two.fileSize, keysOf(two)]).toEqual([
      BigInt(2 ** 40),
      [
        'checksum',
        'createdAt',
        'duration',
        'fileName',
        'fileSize',
        'formatId',
        'id',
        'mimeType',
        's3Key',
        'title',
        'trackNumber',
        'updatedAt',
        'uploadedAt',
      ],
    ]);
  });
});

describe('ReleaseDigitalFormatFileRepository.create (Docker Mongo contract)', () => {
  it('refuses a file on a format that is not stored', async () => {
    const formatId = new ObjectId().toHexString();

    await expect(
      repository.create({
        formatId,
        trackNumber: 1,
        s3Key: `${prefix}orphan.wav`,
        fileName: 'orphan.wav',
        fileSize: BigInt(1),
        mimeType: 'audio/wav',
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await repository.getFileCount(formatId)).toBe(0);
  });
});

describe('ReleaseDigitalFormatFileRepository reads (Docker Mongo contract)', () => {
  it('reads files by id with their format, release and credits in order, whatever the release', async () => {
    const files = await repository.findManyByIdsWithRelease([
      ids.first,
      new ObjectId().toHexString(),
    ]);

    expect(files).toEqual([
      {
        id: ids.first,
        trackNumber: 1,
        title: `Alpha ${word}`,
        duration: null,
        s3Key: `${prefix}${ids.mp3}/1`,
        fileName: expect.any(String),
        mimeType: expect.any(String),
        format: {
          formatType: 'MP3_320KBPS',
          releaseId: ids.listed,
          release: {
            id: ids.listed,
            title: `${prefix}listed`,
            coverArt: expect.any(String),
            publishedAt: AT,
            artistReleases: [
              {
                artist: {
                  displayName: 'Lead',
                  firstName: 'Ceschi',
                  surname: 'Ramos',
                  publishedOn: AT,
                  deletedOn: null,
                },
              },
              { artist: expect.objectContaining({ displayName: 'Guest', publishedOn: null }) },
            ],
          },
        },
      },
    ]);
  });

  it('answers only what anyone may play of the files asked for by id', async () => {
    const asked = [ids.first, ids.flacTrack, ids.draftTrack, ids.withdrawnTrack, ids.second];

    const playable = await repository.findPlayableByIds([...asked, new ObjectId().toHexString()]);

    expect(playable.map(({ id }) => id).sort()).toEqual([ids.first, ids.second].sort());
    expect(await repository.findPlayableByIds([])).toEqual([]);
  });

  it('searches titles of active MP3 files on listed releases, escaped, in title order', async () => {
    const titles = async (q: string, take: number): Promise<Array<string | null>> =>
      (await repository.searchTracksByTitle(q, take)).map(({ title }) => title);

    expect({
      all: await titles(word, 10),
      first: await titles(word.toUpperCase(), 2),
      dotted: await titles(`a.b ${word}`, 10),
    }).toEqual({
      all: [`Alpha ${word}`, `a.b ${word}`, `axb ${word}`, `beta ${word.toUpperCase()}`],
      first: [`Alpha ${word}`, `a.b ${word}`],
      dotted: [`a.b ${word}`],
    });
  });

  it('reads the files of one format type on the listed releases asked for', async () => {
    const files = await repository.findManyByReleaseIdsAndFormatType(
      [ids.listed, ids.draft, ids.other],
      'MP3_320KBPS'
    );

    expect(
      files
        .map(({ id, trackNumber, format }) => ({ id, trackNumber, ...format }))
        .sort((a, b) => a.trackNumber - b.trackNumber)
    ).toEqual(
      [ids.first, ids.second, ids.dotted, ids.wildcard].map((id, index) => ({
        id,
        trackNumber: index + 1,
        formatType: 'MP3_320KBPS',
        releaseId: ids.listed,
      }))
    );
    expect(keysOf(files[0] ?? {})).toEqual(['fileName', 'format', 'id', 's3Key', 'trackNumber']);
  });
});
