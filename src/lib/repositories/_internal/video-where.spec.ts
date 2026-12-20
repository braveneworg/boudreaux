/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  publicVideoFilter,
  publicVideoWhere,
  videoLiveAt,
  videoScheduledAt,
  videoWhere,
} from './video-where';
import { allOf, isPresent, isUnset } from './where-kit';

describe('videoWhere', () => {
  it('draft and published are the null-safe pair over publishedAt', () => {
    expect(videoWhere.draft).toEqual(isUnset('publishedAt'));
    expect(videoWhere.published).toEqual(isPresent('publishedAt'));
  });

  it('archived and notArchived are the null-safe pair over archivedAt', () => {
    expect(videoWhere.archived).toEqual(isPresent('archivedAt'));
    expect(videoWhere.notArchived).toEqual(isUnset('archivedAt'));
  });

  it('live at now bounds a present publishedAt by now', () => {
    const now = new Date('2026-10-01T12:00:00Z');
    expect(videoLiveAt(now)).toEqual({ publishedAt: { not: null, lte: now } });
  });

  it('scheduled at now is a publishedAt still ahead of now', () => {
    const now = new Date('2026-10-01T12:00:00Z');
    expect(videoScheduledAt(now)).toEqual({ publishedAt: { gt: now } });
  });

  // The public listing's filter: `buildListWhere({ visibleAt })` in
  // `video-repository.ts` produces this same `AND`.
  it('public at now is not archived AND live at now', () => {
    const now = new Date('2026-10-01T12:00:00Z');
    expect(publicVideoWhere(now)).toEqual({
      AND: [isUnset('archivedAt'), { publishedAt: { not: null, lte: now } }],
    });
    expect(publicVideoWhere(now)).toEqual(allOf(videoWhere.notArchived, videoLiveAt(now)));
  });
});

describe('publicVideoFilter', () => {
  it('is not archived AND live at now, as a Mongo filter', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');

    expect(publicVideoFilter(now)).toEqual({
      archivedAt: null,
      publishedAt: { $ne: null, $lte: now },
    });
  });
});
