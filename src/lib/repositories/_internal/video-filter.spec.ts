/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';
import { liveVideoFilter, publicVideoFilter, videoFilter } from './video-filter';

const NOW = new Date('2026-10-01T12:00:00Z');

describe('videoFilter', () => {
  it('draft and published are the null-safe pair over publishedAt', () => {
    expect(videoFilter.draft).toEqual(isUnset('publishedAt'));
    expect(videoFilter.published).toEqual(isPresent('publishedAt'));
  });

  it('archived and notArchived are the null-safe pair over archivedAt', () => {
    expect(videoFilter.archived).toEqual(isPresent('archivedAt'));
    expect(videoFilter.notArchived).toEqual(isUnset('archivedAt'));
  });

  it('live at now bounds a present publishedAt by now', () => {
    expect(liveVideoFilter(NOW)).toEqual({ publishedAt: { $ne: null, $lte: NOW } });
  });

  it('public at now is not archived AND live at now', () => {
    expect(publicVideoFilter(NOW)).toEqual({
      archivedAt: null,
      publishedAt: { $ne: null, $lte: NOW },
    });
  });
});
