/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { bioImageFilter, bioLinkFilter, bioMediaFilter } from './bio-media-filter';

describe('bioMediaFilter', () => {
  it('matches generated or legacy origins, or only an explicit custom one', () => {
    expect(bioMediaFilter).toEqual({
      custom: { origin: 'custom' },
      generatedOrLegacy: { origin: { $in: ['generated', null] } },
    });
  });
});

describe('bioLinkFilter', () => {
  it('reference matches true, null and absent', () => {
    expect(bioLinkFilter.reference).toEqual({ reference: { $in: [true, null] } });
  });
});

describe('bioImageFilter', () => {
  it('chosen matches a numeric display position only (null and absent fail $gte)', () => {
    expect(bioImageFilter.chosen).toEqual({ displayOrder: { $gte: 0 } });
  });

  it('displayCandidate is the chosen filter or the suggested flag', () => {
    expect(bioImageFilter.displayCandidate).toEqual({
      $or: [{ displayOrder: { $gte: 0 } }, { isPrimary: true }],
    });
  });

  it('pageCandidate is the chosen filter or a set alt', () => {
    expect(bioImageFilter.pageCandidate).toEqual({
      $or: [{ displayOrder: { $gte: 0 } }, { alt: { $ne: null } }],
    });
  });
});
