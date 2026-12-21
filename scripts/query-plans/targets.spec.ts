/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TARGETS } from './targets';

describe('TARGETS', () => {
  it('declares acceptable leading fields for every target', () => {
    const allHaveLeadingFields = TARGETS.every((t) => t.acceptableLeadingFields.length > 0);

    expect(allHaveLeadingFields).toBe(true);
  });

  it('every requiredKeyPrefix starts with an acceptable leading field', () => {
    const consistent = TARGETS.every(
      (t) => !t.requiredKeyPrefix || t.acceptableLeadingFields.includes(t.requiredKeyPrefix[0])
    );

    expect(consistent).toBe(true);
  });
});
