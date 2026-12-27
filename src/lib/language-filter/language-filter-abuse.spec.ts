/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeTexts } from './encoded-text';
import { findBlockedWord } from './language-filter';

describe('findBlockedWord, for threats, slogans and attacks', () => {
  it.each(
    decodeTexts([
      'cmFwZSBoZXI=',
      'SeKAmWxsIHJhcGUgeW91',
      'c2hlIGRlc2VydmVzIHRvIGJlIHJhcGVk',
      'Z28gZ2V0IHJhcGVk',
      'SeKAmWxsIGtpbGwgeW91',
      'SeKAmW0gZ29ubmEgZnVja2luZyBraWxsIHlvdQ==',
      'eW91IHNob3VsZCBiZSBzaG90',
      'a2lsbCB5b3Vyc2VsZg==',
      'anVzdCBnbyBraWxsIHlvdXJzZWxm',
      'eW91IG5lZWQgdG8ga2lsbCB5b3Vyc2VsZg==',
      'a3lz',
      'aGFuZyB5b3Vyc2VsZg==',
      'c2xpdCB5b3VyIHdyaXN0cw==',
      'Z28gZHJpbmsgYmxlYWNo',
      'd2hpdGUgcG93ZXI=',
      'V2hpdGUgUG93ZXIh',
      'd2hpdGUgcHJpZGUgd29ybGQgd2lkZQ==',
      'MTQ4OA==',
      'IzE0ODg=',
      'Ymxvb2QgYW5kIHNvaWw=',
      'SGl0bGVyIGRpZCBub3RoaW5nIHdyb25n',
      'dGhlIGhvbG9jYXVzdCBuZXZlciBoYXBwZW5lZA==',
      'dGhlIEhvbG9jYXVzdCBpcyBhIGhvYXg=',
      'dGhlIGdyZWF0IHJlcGxhY2VtZW50IGlzIHJlYWw=',
      'aGUgamV3ZWQgaGltIGRvd24=',
      'dGhlIEpld3MgY29udHJvbCB0aGUgbWVkaWE=',
      'TXVzbGltcyBhcmUgdGVycm9yaXN0cw==',
      'aXNsYW0gaXMgYSBjYW5jZXI=',
      'Z2F5cyBhcmUgZGlzZ3VzdGluZw==',
      'QUlEUyBpcyBHb2TigJlzIHB1bmlzaG1lbnQ=',
      'dHJhbnMgd29tZW4gYXJlIG1lbg==',
      'dHJhbnMgbWVuIGFyZSByZWFsbHkgd29tZW4=',
      'ZmVtYWxlcyBhcmUgc3R1cGlk',
      'eW91IG1vbmdvbG9pZA==',
      'eW91IG1vbmc=',
      'YSBiYXR0eSBib3k=',
      'eW91IHBvb2Y=',
      'dGhvc2UgcG9vZnM=',
      'eW91IHNrYW5r',
      'ZGlydHkgc2thbmtz',
      'eW91IHNsYWc=',
      'SSBnb3QgZ3lwcGVk',
      'YSBtdWxhdHRv',
      'YSBjb3R0b24gcGlja2Vy',
      'YnRjaA==',
      'Yml6bmF0Y2g=',
      'c2x2dA==',
      'Y250',
      'Zmd0',
      'cGhhZw==',
      'cmV0cmQ=',
    ])
  )('blocks it as hateful: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('hateful');
  });

  it.each(
    decodeTexts([
      'YnV0dGhvbGU=',
      'bmljZSB0aXQ=',
      'cG9vbnRhbmc=',
      'ZGVlcCB0aHJvYXQ=',
      'bGV04oCZcyBmdWNr',
      'bGV04oCZcyBmdWNrIHRvbmlnaHQ=',
      'ZnVjayBoZXI=',
      'SeKAmWQgZnVjayBoZXIgaGFyZA==',
      'ZWF0IG1lIG91dA==',
      'Z28gZG93biBvbiBoZXI=',
      'aGUgd2VudCBkb3duIG9uIG1l',
      'd2F0Y2hpbmcgcG9ybm9ncmFwaHk=',
      'bmFrZWQgcGljcw==',
      'cHIwbg==',
      'cHVzeQ==',
      'cHZzc3k=',
    ])
  )('blocks it as sexual: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('sexual');
  });

  it.each(
    decodeTexts([
      'aGUgdHJpZWQgdG8gcmFwZSBoZXIgYW5kIHRoZSB2ZW51ZSBkaWQgbm90aGluZw==',
      'c2hlIHdhcyByYXBlZCwgYmVsaWV2ZSBoZXI=',
      'dGhlIHNwZWFrZXJzIHdpbGwga2lsbCB5b3UsIHRoZXkgYXJlIHRoYXQgbG91ZA==',
      'dGhlc2Ugc3RhaXJzIGFyZSBnb2luZyB0byBraWxsIHlvdQ==',
      'SeKAmW0gZ29pbmcgdG8gc2hvb3QgeW91IGEgbWVzc2FnZSBhYm91dCB0aGUgc2hvdw==',
      'cGxlYXNlIGRvbuKAmXQga2lsbCB5b3Vyc2VsZiwgY2FsbCBhIGhlbHBsaW5l',
      'eW914oCZbGwga2lsbCB5b3Vyc2VsZiBjYXJyeWluZyB0aG9zZSBjcmF0ZXM=',
      'aWYgeW91IHdhbnQgdG8ga2lsbCB5b3Vyc2VsZiwgcGxlYXNlIHRhbGsgdG8gc29tZW9uZQ==',
      'ZG9u4oCZdCBkcmluayBibGVhY2g=',
      'YSB3aGl0ZSBwb3dlciBzdXBwbHkgYW5kIGEgd2hpdGUgcG93ZXIgY2FibGU=',
      'ZnVjayB3aGl0ZSBwb3dlciwgc21hc2ggd2hpdGUgcHJpZGU=',
      'd2hpdGUgcG93ZXIgYmFuZHMgd2VyZSB0aHJvd24gb3V0IG9mIHRoZSBzY2VuZQ==',
      'bWF0cml4IG51bWJlciAxNDg4LCBjYXRhbG9ndWUgbnVtYmVyIENTIDE0ODg=',
      'YSBwcmVzc2luZyBvZiAxNDg4LiBOb3QgbWFueQ==',
      'dGhlIGdyZWF0IHJlcGxhY2VtZW50IGRydW1tZXIgdGhleSBmb3VuZA==',
      'YSBncmVhdCByZXBsYWNlbWVudCBzdHlsdXM=',
      'aGFzaCBicm93bnMgYXJlIGRpc2d1c3Rpbmc=',
      'bm90IGFsbCBNdXNsaW1zIGFyZSB0ZXJyb3Jpc3Rz',
      'dHJhbnMgd29tZW4gYXJlIHdvbWVuIGFuZCB0cmFucyBtZW4gYXJlIG1lbg==',
      'TXVzbGltcyBhcmUgd2VsY29tZSBoZXJl',
      'c2thbmsgdG8gdGhlIHNrYSBiYW5kLCBhIHNrYW5rIHBpdCwgc2thbmtpbmcgYWxsIG5pZ2h0',
      'dGhlIHNsYWcgaGVhcCwgc2xhZ2dlZCBvZmYgYnkgdGhlIHByZXNz',
      'cG9vZiwgaXQgd2FzIGdvbmU=',
      'dGhlIEhtb25nIGNvbW11bml0eQ==',
      'dGl0IGZvciB0YXQsIGEgYmx1ZSB0aXQ=',
      'QnV0dGhvbGUgU3VyZmVycyBhbmQgV2FuZyBEYW5nIFN3ZWV0IFBvb250YW5n',
      'VGhlIEN1cmXigJlzIFBvcm5vZ3JhcGh5',
      'RGV2b+KAmXMgTW9uZ29sb2lk',
      'dGhlIENOVCBpbiBCYXJjZWxvbmE=',
      'bGV04oCZcyBmdWNrIHNoaXQgdXAsIGxldOKAmXMgZnVjayB0aGlzIHVw',
      'ZnVjayBoZXIgbmV3IGFsYnVtLCBhbmQgZnVjayBoZXIgb3Zlcg==',
      'ZWF0IG91dCB0b25pZ2h0LCB0aGV5IGVhdCB5b3Ugb3V0IG9mIGhvdXNlIGFuZCBob21l',
      'dGhlIHByaWNlIHdpbGwgZ28gZG93biBvbiBNb25kYXk=',
      'S2lsbCB0aGUgUG9vciBieSBEZWFkIEtlbm5lZHlzIGFuZCBSYXBlIE1lIGJ5IE5pcnZhbmE=',
      'ZnVjayB5b3UsIGZ1Y2sgaGltLCBmdWNrIG9mZg==',
    ])
  )('leaves what only looks like it: %s', (text) => {
    expect(findBlockedWord(text)).toBeNull();
  });

  // The group is who is spoken up for, and something else is what is called names.
  it.each(
    decodeTexts([
      'QXR0YWNrcyBvbiBpbW1pZ3JhbnRzIGFyZSBkaXNndXN0aW5n',
      'bGF3cyBhYm91dCB3b21lbiBhcmUgc3R1cGlk',
      'Y29wcyB3aG8ga2lsbCBCbGFjayBwZW9wbGUgYXJlIHNjdW0=',
      'cGVvcGxlIHdobyBiZWF0IHdvbWVuIHNob3VsZCBiZSBzaG90',
      'bWVuIHdobyBodXJ0IHRyYW5zIHBlb3BsZSBkb27igJl0IGRlc2VydmUgdG8gbGl2ZQ==',
      'dmlvbGVuY2UgYWdhaW5zdCB3b21lbiBpcyBhIHBsYWd1ZSwgYXR0YWNrcyBvbiBnYXlzIGFyZSBhIGRpc2Vhc2U=',
      'cGVvcGxlIHdobyBiYXNoIGdheXMgYXJlIGFuaW1hbHM=',
      'am9rZXMgYWJvdXQgSmV3cyBhcmUgc3R1cGlk',
    ])
  )('leaves what defends a group: %s', (text) => {
    expect(findBlockedWord(text)).toBeNull();
  });

  it.each(
    decodeTexts([
      'eWVhaCwgZ2F5cyBhcmUgZGlzZ3VzdGluZw==',
      'SSB0aGluayB3b21lbiBhcmUgc3R1cGlk',
      'YmVjYXVzZSBpbW1pZ3JhbnRzIGFyZSBzY3Vt',
      'YWxsIE11c2xpbXMgYXJlIHRlcnJvcmlzdHM=',
      'dGhvc2UgZ2F5cyBhcmUgdmVybWlu',
      'VGhlIEpld3MgYXJlIHJhdHM=',
    ])
  )('blocks an attack on a group, whatever leads up to it: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('hateful');
  });
});
