/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  bioImageFilter,
  bioImageWhere,
  bioLinkFilter,
  bioLinkWhere,
  bioMediaFilter,
  bioMediaWhere,
} from './bio-media-where';
import { isPresent, isUnsetOr } from './where-kit';

describe('bioImageWhere', () => {
  it('chosen matches a numeric display position only (null and absent fail gte)', () => {
    expect(bioImageWhere.chosen).toEqual({ displayOrder: { gte: 0 } });
  });

  it('displayCandidate is the chosen fragment or the suggested flag', () => {
    expect(bioImageWhere.displayCandidate).toEqual({
      OR: [bioImageWhere.chosen, { isPrimary: true }],
    });
  });

  it('pageCandidate is the chosen fragment or a set alt', () => {
    expect(bioImageWhere.pageCandidate).toEqual({
      OR: [bioImageWhere.chosen, isPresent('alt')],
    });
  });
});

describe('bioMediaWhere', () => {
  it('generatedOrLegacy reads an unset origin as generated; custom is the explicit value', () => {
    expect(bioMediaWhere.generatedOrLegacy).toEqual(isUnsetOr('origin', 'generated'));
    expect(bioMediaWhere.custom).toEqual({ origin: 'custom' });
  });
});

describe('bioLinkWhere', () => {
  it('reference reads an unset flag as true', () => {
    expect(bioLinkWhere.reference).toEqual(isUnsetOr('reference', true));
  });
});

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
