/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Double, Long, ObjectId } from 'mongodb';

import { toDocument, toFilter, toRow } from './documents';
import { sampleRow } from './sample-rows';

const ARTIST_ID = '507f1f77bcf86cd799439011';
const RELEASE_ID = '507f1f77bcf86cd799439012';
const NOW = new Date('2026-12-20T12:00:00.000Z');

describe('toDocument', () => {
  it('stores an id field as an ObjectId and an integer as a 64-bit one', () => {
    const row = { artistId: ARTIST_ID, releaseId: RELEASE_ID, position: 2 };

    expect(toDocument('artistRelease', row, NOW)).toEqual({
      artistId: new ObjectId(ARTIST_ID),
      releaseId: new ObjectId(RELEASE_ID),
      position: Long.fromNumber(2),
    });
  });

  it('stores a text id under _id, as the text it is', () => {
    const row = sampleRow('authenticator', 'credential');
    const document = toDocument('authenticator', row, NOW);

    expect([document._id, 'credentialID' in document]).toEqual(['credential', false]);
    expect(toFilter('authenticator', { id: 'credential' })).toEqual({ _id: 'credential' });
  });

  it('stores the defaults and the timestamps a row does not name', () => {
    expect(toDocument('playlist', { ownerId: ARTIST_ID, title: 'mix' }, NOW)).toEqual({
      ownerId: new ObjectId(ARTIST_ID),
      title: 'mix',
      isPublic: false,
      itemCount: Long.fromNumber(0),
      totalDuration: Long.fromNumber(0),
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it('leaves out a field named as undefined, even one with a default', () => {
    const row = { artistId: ARTIST_ID, releaseId: RELEASE_ID, position: undefined };

    expect(toDocument('artistRelease', row, NOW)).not.toHaveProperty('position');
  });

  it('stores null where a row names null, on an id field too', () => {
    const { releaseId, src } = toDocument('image', { releaseId: null, src: null }, NOW);

    expect([releaseId, src]).toEqual([null, null]);
  });

  it('stores a floating-point field as a double, whole number or not', () => {
    const row = { artistId: ARTIST_ID, url: 'a', faceScore: 99 };

    expect(toDocument('artistBioImage', row, NOW).faceScore).toEqual(new Double(99));
  });
});

describe('toRow', () => {
  it('reads an ObjectId as its hex string and a 64-bit integer as a number', () => {
    const document = {
      _id: new ObjectId(ARTIST_ID),
      releaseId: new ObjectId(RELEASE_ID),
      position: Long.fromNumber(3),
    };

    expect(toRow('artistRelease', document, ['id', 'releaseId', 'position'])).toEqual({
      id: ARTIST_ID,
      releaseId: RELEASE_ID,
      position: 3,
    });
  });

  it('reads a byte count as a bigint', () => {
    const document = { _id: new ObjectId(), totalFileSize: Long.fromNumber(30) };

    expect(toRow('releaseDigitalFormat', document, ['totalFileSize'])).toEqual({
      totalFileSize: BigInt(30),
    });
  });

  it('reads an absent field as null', () => {
    expect(toRow('artist', { _id: new ObjectId() }, ['publishedOn'])).toEqual({
      publishedOn: null,
    });
  });
});

describe('toFilter', () => {
  it('matches a row by its id', () => {
    expect(toFilter('artist', { id: ARTIST_ID })).toEqual({ _id: new ObjectId(ARTIST_ID) });
  });

  it('matches any of several ids', () => {
    expect(toFilter('artistRelease', { releaseId: [ARTIST_ID, RELEASE_ID] })).toEqual({
      releaseId: { $in: [new ObjectId(ARTIST_ID), new ObjectId(RELEASE_ID)] },
    });
  });

  it('matches text by what it starts with, reading the prefix as text', () => {
    expect(toFilter('artist', { slug: { startsWith: 'a.(' } })).toEqual({
      slug: { $regex: '^a\\.\\(' },
    });
  });

  it('refuses a match that names nothing, which would reach every row', () => {
    expect(() => toFilter('artist', {})).toThrow('names no field');
  });

  it('refuses a match on an undefined value, which would reach other rows', () => {
    expect(() => toFilter('artist', { slug: undefined })).toThrow('artist.slug');
  });
});
