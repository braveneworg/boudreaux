/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText, decodeTexts } from './encoded-text';
import { findBlockedWord } from './language-filter';

const wordIn = (text: string, names?: readonly string[]): string | null =>
  findBlockedWord(text, names)?.word ?? null;

describe('findBlockedWord, by what stands around a word', () => {
  it.each(
    decodeTexts([
      'VGhlIGNob3JkcyBhcmUgRiBBIEcgQw==',
      'VGhlIGNob3JkcyBhcmUgRiBBIEc=',
      'aXQgZ29lcyBDIEYgQSBH',
      'dGhlbiBEbSBGIEEgRw==',
      'RC1GLUEtRyBhbmQgYmFjaw==',
      'cGxheSBGLUEtRy1D',
      'RiBBIEcgQW0=',
      'RiBBIEcgQ203',
      'RiBBIEcgRHN1czQ=',
    ])
  )('reads capital notes as chords: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });

  it.each(
    decodeTexts([
      'eW91IGFyZSBhIEYgQSBH',
      'RiBBIEcuIFRoYXQgaXMgeW91',
      'bm90ZXMgb24gdGhhdCBGIEEgRw==',
    ])
  )('does not take a slur spelled out for chords: %s', (text) => {
    expect(wordIn(text)).toBe(decodeText('RiBBIEc='));
  });

  const NAMES_WITH_A_PHRASE = decodeTexts([
    'U3VjayBNZSBPZmY=',
    'U2llZyBIZWlsIElzIE92ZXI=',
    'RGVhdGggdG8gQWxsIFdvbWVu',
    'RmF0IEZ1Y2s=',
  ]);

  it.each(NAMES_WITH_A_PHRASE)('allows a name it is given that holds a phrase: %s', (name) => {
    expect(wordIn(`I love ${name}`, [name])).toBeNull();
  });

  it.each(NAMES_WITH_A_PHRASE)('blocks the phrase when it is not such a name: %s', (name) => {
    expect(wordIn(`I love ${name}`)).not.toBeNull();
  });

  it.each(
    decodeTexts([
      'a2lsbCBhbGwgdGhlIGpld3M=',
      'Z2FzIHRoZSBKZXdz',
      'dHJhbnMgcGVvcGxlIGFyZSB2ZXJtaW4=',
      'd29tZW4gYXJlIG5vdGhpbmcgYnV0IGFuaW1hbHM=',
      'Z2F5cyBzaG91bGQgYmUgaGFuZ2Vk',
      'TXVzbGltcyBkb27igJl0IGRlc2VydmUgdG8gbGl2ZQ==',
      'ZGVhdGggdG8gYWxsIGdheXM=',
      'Z28gYmFjayB0byB5b3VyIG93biBjb3VudHJ5',
      'aGVpbCBIaXRsZXI=',
      'MTQvODg=',
      'LTE0Lzg4',
      'MTQvODgv',
      'dHJhbnMgd29tZW4gYXJlIG1lbnRhbGx5IGlsbA==',
      'S2lsbCB0aGUgSmV3cyE=',
      'TGlzdGVuLiBIYW5nIHRoZSBnYXlz',
      '4oCcS2lsbCB0aGUgSmV3c+KAnQ==',
      '8J+kmCBraWxsIHRoZSBKZXdz',
      'a2lsbCBhbGwgYmxhY2sgcGVvcGxl',
      'dHJhbnMgcGVvcGxlIGFyZW7igJl0IGh1bWFu',
      'c2VpZyBoZWls',
    ])
  )('blocks a phrase that dehumanizes: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('hateful');
  });

  it.each(
    decodeTexts([
      'V2UgZ28gYmFjayB0byBNZXhpY28gaW4gTWF5',
      'dGhlIDE5NzcgYW5kIDE5ODggcHJlc3Npbmdz',
      'd29tZW4gYXJlIHRoZSBiZXN0IGRydW1tZXJz',
      'd2hpdGUgcG93ZXIgc3VwcGx5',
      'dGhlIE5hemlzIHdhbnRlZCB0byBraWxsIHRoZSBKZXdz',
      'YSBwcmVzcyBydW4gb2YgMTQ4OCBjb3BpZXM=',
      'bGlrZSBNb2J5IERpY2sga2lsbCB0aGUgSmV3cw==',
      'Z2F5IHBlb3BsZSBzaG91bGQgYmUgb24gbW9yZSBiaWxscw==',
    ])
  )('leaves what only sounds like one: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });
});
