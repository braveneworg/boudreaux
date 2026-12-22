/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS, modelNameOf, type ModelKey } from './registry';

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

describe('MODEL_DEFINITIONS', () => {
  // Nothing read them (#984): their collections are dropped by the switch's
  // clean-up, and a schema left here would make the index script create them again.
  it('defines none of the seven models nothing reads', () => {
    const unused = [
      'Authenticator',
      'Genre',
      'Label',
      'Tag',
      'Variants',
      'Instrument',
      'GuestDownloadCount',
    ];

    expect(Object.values(MODEL_DEFINITIONS).filter(({ name }) => unused.includes(name))).toEqual(
      []
    );
  });
});
