/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Double, Long } from 'mongodb';
import { Types } from 'mongoose';

import { projectionOf, toPartialRow, toRow } from './stored-rows';

const RELEASE_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60718');
const IMAGE_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60719');
const CREATED = new Date('2026-01-02T03:04:05.000Z');

describe('toRow', () => {
  it('reads ids as text and an absent optional field as null', () => {
    const row = toRow('image', {
      _id: IMAGE_ID,
      src: 'https://cdn/x.jpg',
      releaseId: RELEASE_ID,
      sortOrder: 2,
      createdAt: CREATED,
    });

    expect(row).toEqual({
      id: IMAGE_ID.toHexString(),
      src: 'https://cdn/x.jpg',
      caption: null,
      altText: null,
      sortOrder: 2,
      releaseId: RELEASE_ID.toHexString(),
      urlId: null,
      createdAt: CREATED,
      updatedAt: null,
    });
  });

  it('reads an absent required field as its fixed default, and an optional one as null', () => {
    const { position } = toRow('artistRelease', { _id: 'c' });
    const { emailVerified, role } = toPartialRow('user', { _id: 'u' }, ['emailVerified', 'role']);

    expect([position, emailVerified, role]).toEqual([0, false, null]);
  });

  it('reads an absent list as empty, as Prisma does', () => {
    const row = toRow('artist', { _id: IMAGE_ID, firstName: 'A', surname: 'B', slug: 'a-b' });

    expect({ notes: row.notes, links: row.links }).toEqual({ notes: [], links: null });
  });

  it('reads the lists inside an embedded document as empty when absent', () => {
    const row = toRow('artist', {
      _id: IMAGE_ID,
      firstName: 'A',
      surname: 'B',
      slug: 'a-b',
      links: { websites: [{ url: 'https://a.example' }], contact: [{ heading: 'Booking' }] },
    });

    expect(row.links).toEqual({
      websites: [{ label: null, url: 'https://a.example' }],
      social: [],
      contact: [{ heading: 'Booking', links: [] }],
    });
  });

  it.each([
    ['a number, as the driver reads it', 7],
    ['a Long, as the driver reads it unpromoted', Long.fromNumber(7)],
    ['a bigint, as a record just created holds it', 7n],
  ])('reads a 64-bit integer that is %s as a number', (_stored, sortOrder) => {
    const row = toRow('image', { _id: IMAGE_ID, src: 'x', sortOrder });

    expect(row.sortOrder).toBe(7);
  });

  it.each([
    ['a number', 1_234],
    ['a Long', Long.fromNumber(1_234)],
  ])('reads a big integer stored as %s as a bigint', (_stored, fileSize) => {
    const row = toRow('releaseDigitalFormat', {
      _id: IMAGE_ID,
      releaseId: RELEASE_ID,
      formatType: 'MP3_320KBPS',
      fileSize,
    });

    expect(row.fileSize).toBe(1_234n);
  });

  // A record just created holds what the write was cast to, the driver's own decimal.
  it('reads a decimal as a number, on the row and inside a list', () => {
    const row = toPartialRow(
      'video',
      {
        frameRate: new Double(29.97),
        posterCandidates: [{ url: 'x', atSeconds: new Double(1.5), score: 3 }],
      },
      ['frameRate', 'posterCandidates']
    );

    expect(row).toEqual({
      frameRate: 29.97,
      posterCandidates: [{ url: 'x', atSeconds: 1.5, score: 3 }],
    });
  });

  it('keeps a model keyed by text keyed by its text', () => {
    const row = toRow('authenticator', {
      _id: 'credential-1',
      userId: RELEASE_ID,
      credentialPublicKey: 'key',
      counter: 0,
      credentialDeviceType: 'singleDevice',
      credentialBackedUp: false,
    });

    expect(row.id).toBe('credential-1');
  });

  it('passes a JSON value through as it is stored', () => {
    const progress = { step: 'research', done: 2, of: [1, 2] };

    const row = toRow('artist', {
      _id: IMAGE_ID,
      firstName: 'A',
      surname: 'B',
      slug: 'a-b',
      bioProgress: progress,
    });

    expect(row.bioProgress).toEqual(progress);
  });

  it('leaves out a stored field the schema no longer names, as Prisma does', () => {
    const row = toRow('image', { _id: IMAGE_ID, src: 'x', sortOrder: 0, legacyField: 'old' });

    expect(Object.keys(row)).not.toContain('legacyField');
  });

  it('refuses something that is not a document', () => {
    expect(() => toRow('image', null)).toThrow('Not a stored Image');
  });
});

describe('toPartialRow', () => {
  it('reads only the fields asked for, an absent one as null', () => {
    const row = toPartialRow('image', { _id: IMAGE_ID, src: 'x', sortOrder: 0 }, [
      'id',
      'src',
      'caption',
    ]);

    expect(row).toEqual({ id: IMAGE_ID.toHexString(), src: 'x', caption: null });
  });
});

describe('projectionOf', () => {
  it('asks for the fields of a row by the names they are stored under', () => {
    expect(projectionOf(['id', 'src', 'caption'])).toEqual({ _id: 1, src: 1, caption: 1 });
  });
});
