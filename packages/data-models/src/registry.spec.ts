/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { modelNameOf, type ModelKey } from './registry';

describe('modelNameOf', () => {
  it('gives the name a model is stored under', () => {
    expect(modelNameOf('releaseDigitalFormatFile')).toBe('ReleaseDigitalFormatFile');
  });

  it('refuses a key no model is defined as', () => {
    // Safe: a key from outside the compiler's sight is the case under test.
    const unknownKey = 'tracks' as ModelKey;

    expect(() => modelNameOf(unknownKey)).toThrow('No model is defined as tracks');
  });
});
