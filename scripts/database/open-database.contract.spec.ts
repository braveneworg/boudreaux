/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { Long } from 'mongodb';
import { Types } from 'mongoose';

import {
  countRows,
  findRows,
  insertRow,
  readRow,
  requireContractDatabaseUrl,
} from '@/test-utils/contract-db/contract-database';

import { EVERY_ROW } from './filters';
import { openDatabase } from './open-database';

const stamp = `tools-${randomUUID().slice(0, 8)}`;
const database = openDatabase(requireContractDatabaseUrl());

const artistNamed = (name: string) => ({
  firstName: 'Tool',
  surname: name,
  slug: `${stamp}-${name}`,
});
const releaseNamed = (name: string) => ({
  title: `${stamp} ${name}`,
  releasedOn: new Date('2024-01-01T00:00:00.000Z'),
  coverArt: 'https://example.com/cover.jpg',
});

afterAll(async () => {
  await database.purge('artist', { slug: { $regex: `^${stamp}` } });
  await database.purge('release', { title: { $regex: `^${stamp}` } });
  await database.purge('featuredArtist', { displayName: { $regex: `^${stamp}` } });
  await database.close();
});

describe('creating rows', () => {
  it('stores a row under the id chosen for it, with the defaults of its schema', async () => {
    const id = 'a1b2c3d4e5f6a1b2c3d4e5f6';
    await database.purge('artist', { _id: id });

    const created = await database.create('artist', { _id: id, ...artistNamed('chosen') });

    expect(created).toMatchObject({ id, surname: 'chosen', displayName: null });
    expect(await readRow('artist', id, ['surname', 'createdAt'])).toEqual({
      surname: 'chosen',
      createdAt: created.createdAt,
    });
  });

  it('stores several rows, and answers them in the order given', async () => {
    const created = await database.createMany('artist', [artistNamed('b'), artistNamed('a')]);

    expect(created.map(({ surname }) => surname)).toEqual(['b', 'a']);
    expect(await countRows('artist', { id: created.map(({ id }) => id) })).toBe(2);
  });

  it('refuses a row that lacks a field every row must have', async () => {
    await expect(
      // Safe: the cast stands in for a row the compiler would refuse.
      database.create('release', { title: `${stamp} bare` } as ReturnType<typeof releaseNamed>)
    ).rejects.toThrow(/releasedOn/);
  });
});

describe('reading rows', () => {
  it('answers the rows matched, in the order asked for', async () => {
    await database.createMany('release', [releaseNamed('read 1'), releaseNamed('read 2')]);

    const found = await database.find(
      'release',
      { title: { $regex: `^${stamp} read` } },
      { title: -1 }
    );

    expect(found.map(({ title }) => title)).toEqual([`${stamp} read 2`, `${stamp} read 1`]);
  });

  it('answers one row, or null when none is matched', async () => {
    const { id } = await database.create('release', releaseNamed('one'));

    expect(await database.findOne('release', { _id: id })).toMatchObject({ id });
    expect(await database.findOne('release', { title: `${stamp} none` })).toBeNull();
  });

  it('says which row is missing when one had to be there', async () => {
    await expect(database.get('release', { title: `${stamp} none` })).rejects.toThrow(
      `No release matches {"title":"${stamp} none"}`
    );
  });

  it('counts the rows matched', async () => {
    await database.createMany('release', [releaseNamed('count 1'), releaseNamed('count 2')]);

    expect(await database.count('release', { title: { $regex: `^${stamp} count` } })).toBe(2);
  });
});

describe('changing rows', () => {
  it('sets the fields given on the rows matched, and nothing else', async () => {
    const { id } = await database.create('artist', { ...artistNamed('changed'), bio: 'kept' });

    await database.update('artist', { _id: id }, { displayName: 'Changed' });

    expect(await readRow('artist', id, ['displayName', 'bio'])).toEqual({
      displayName: 'Changed',
      bio: 'kept',
    });
  });
});

describe('updating a whole number', () => {
  it('sets it, stored as the application stores it', async () => {
    const { id } = await database.create('featuredArtist', { displayName: `${stamp} placed` });

    await database.update('featuredArtist', { _id: id }, { position: 3 });

    const stored = await (
      await database.connection()
    )
      .collection('featuredArtists')
      .findOne({ _id: new Types.ObjectId(id) }, { promoteLongs: false });
    expect(stored?.position).toEqual(Long.fromNumber(3));
  });

  it('refuses to empty one every row must have', async () => {
    const { id } = await database.create('featuredArtist', { displayName: `${stamp} numbered` });

    // Safe: a value the type forbids, which is what the refusal is for.
    const emptied = { position: null } as unknown as { position: number };
    await expect(database.update('featuredArtist', { _id: id }, emptied)).rejects.toThrow(
      /position/
    );
  });
});

describe('removing rows', () => {
  it('leaves everything as it was when it fails part way', async () => {
    const release = await database.create('release', releaseNamed('half'));
    await database.create('releaseDigitalFormat', { releaseId: release.id, formatType: 'WAV' });
    const connection = await database.connection();
    const failing = vi
      .spyOn(connection.model('ReleaseDigitalFormat'), 'deleteMany')
      .mockImplementation(() => {
        throw new Error('lost the connection');
      });

    await expect(database.remove('release', { _id: release.id })).rejects.toThrow('lost');
    failing.mockRestore();

    expect(await database.count('release', { _id: release.id })).toBe(1);
  });

  it('takes every row that points at them, one that forbids it too, when purged', async () => {
    const artist = await database.create('artist', artistNamed('parent'));
    const release = await database.create('release', releaseNamed('parent'));
    await insertRow('artistRelease', { artistId: artist.id, releaseId: release.id });
    const format = await database.create('releaseDigitalFormat', {
      releaseId: release.id,
      formatType: 'AAC',
    });
    await database.create('releaseDigitalFormatFile', {
      formatId: format.id,
      trackNumber: 1,
      s3Key: `${stamp}.m4a`,
      fileName: 'track.m4a',
      fileSize: BigInt(5_000_000_000),
      mimeType: 'audio/aac',
    });

    await database.purge('release', { _id: release.id });

    expect(
      await Promise.all([
        countRows('release', { id: release.id }),
        countRows('artistRelease', { releaseId: release.id }),
        countRows('releaseDigitalFormat', { releaseId: release.id }),
        countRows('releaseDigitalFormatFile', { formatId: format.id }),
        countRows('artist', { id: artist.id }),
      ])
    ).toEqual([0, 0, 0, 0, 1]);
  });

  it('is refused by a row that must not lose it, before anything is removed', async () => {
    const artist = await database.create('artist', artistNamed('held'));
    const release = await database.create('release', releaseNamed('held'));
    const { id } = await database.create('releaseDigitalFormat', {
      releaseId: release.id,
      formatType: 'AAC',
    });
    await insertRow('artistRelease', { artistId: artist.id, releaseId: release.id });

    await expect(database.remove('release', { _id: release.id })).rejects.toThrow(
      'Cannot remove release: artistRelease.releaseId still points at it'
    );

    expect(await countRows('releaseDigitalFormat', { id })).toBe(1);
    await database.purge('artistRelease', { releaseId: release.id });
    await database.remove('release', { _id: release.id });
    expect(await countRows('releaseDigitalFormat', { id })).toBe(0);
  });

  it('keeps a row whose link is only cleared', async () => {
    const release = await database.create('release', releaseNamed('linked'));
    const { id } = await database.create('image', { src: `${stamp}.png`, releaseId: release.id });

    await database.purge('release', { _id: release.id });

    expect(await findRows('image', { id }, ['releaseId'])).toEqual([{ releaseId: null }]);
    await database.purge('image', { _id: id });
  });
});

describe('a filter that names nothing', () => {
  const unset: string | undefined = undefined;

  it.each([
    ['no field', {}],
    ['a field without a value', { _id: unset }],
    ['an operator without a value', { _id: { $in: undefined } }],
  ])('is refused, as it would reach rows of others: %s', async (_label, filter) => {
    await expect(database.purge('artist', filter)).rejects.toThrow(/artist/);
    await expect(database.find('artist', filter)).rejects.toThrow(/artist/);
    await expect(database.count('artist', filter)).rejects.toThrow(/artist/);
    await expect(database.update('artist', filter, { bio: 'x' })).rejects.toThrow(/artist/);
  });
});

describe('every row', () => {
  it('is reached when it is asked for by name', async () => {
    await database.create('artist', artistNamed('any'));

    expect(await database.count('artist', EVERY_ROW)).toBeGreaterThan(0);
  });
});

describe('a database that does not answer', () => {
  const unreachable = 'mongodb://localhost:1/none?serverSelectionTimeoutMS=100';

  it('is closed without a second error, so the first one is what is seen', async () => {
    const other = openDatabase(unreachable);
    await expect(other.connection()).rejects.toThrow(/ECONNREFUSED/);

    await expect(other.close()).resolves.toBeUndefined();
  });

  it('is asked again on the next use', async () => {
    const other = openDatabase(unreachable);
    const first = other.connection();
    await expect(first).rejects.toThrow(/ECONNREFUSED/);

    const second = other.connection();
    await expect(second).rejects.toThrow(/ECONNREFUSED/);

    expect(second).not.toBe(first);
  });
});

describe('closing', () => {
  it('can be used again after it was closed, and closed without having been used', async () => {
    const other = openDatabase(requireContractDatabaseUrl());

    await other.close();
    await other.count('artist', { slug: `${stamp}-none` });
    await other.close();

    expect(await other.count('artist', { slug: `${stamp}-none` })).toBe(0);
    await other.close();
  });
});
