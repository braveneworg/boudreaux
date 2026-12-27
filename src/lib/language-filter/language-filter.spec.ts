/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText, decodeTexts } from './encoded-text';
import { findBlockedWord } from './language-filter';

const wordIn = (text: string, names?: readonly string[]): string | null =>
  findBlockedWord(text, names)?.word ?? null;

describe('findBlockedWord', () => {
  it.each(
    decodeTexts([
      'ZnVjaywgZnVja2VkLCBmdWNraW5nLCBmdWNraW4sIGZ1Y2tlciwgbW90aGVyZnVja2VyLCBmdWNraW5nLWEsIGZ1Y2tpbi1h',
      'c2hpdCBidWxsc2hpdCBhc3MgYXNzaG9sZSBqYWNrYXNzIGRhbW4gZ29kZGFtbiBnb2RkYW1taXQgZ29kZGFtbml0IGhvbHkgc2hpdA==',
      'ZipjayB0aGlzIHNoKnQsIHMqKnQsIGEqKmhvbGUsIGYqKmssIG1vdGhlcmYqY2tlciwgZCptbg==',
      'YmFzdGFyZCwgY3JhcCwgcGlzcyBvZmYsIHdhbmtlciwgYm9sbG9ja3M=',
      'dGhhdCByaWZmIGlzIGZhdC4gRnVjaywgSSBuZWVkIGl0LiBJdCBzb3VuZHMgc28gZmF0LCBmdWNrISBUaGF0IGJhc3MgaXMgZmF0IGZ1Y2sgeWVhaA==',
      'YSBiaWcgZmF0IGZ1Y2sgeW91IHRvIFRpY2tldG1hc3RlciwgYW5kIGEgYmlnIGZhdCBmdWNrIG9mZg==',
      'SSB3YW50IHRvIGZ1Y2sgeW91IHVwLCBvciBmdWNrIHlvdSBhbGwgdXAsIG9yIGZ1Y2sgeW91IG92ZXI=',
    ])
  )('lets the board swear: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });

  it.each(
    decodeTexts([
      'dHJhbnMsIHRyYW5zZ2VuZGVyLCBnYXksIGxlc2JpYW4sIGJpLCBxdWVlciBhbmQgbm9uYmluYXJ5IHB1bmtzIHRvIHRoZSBmcm9udA==',
      'QmxhY2ssIEFzaWFuLCBNZXhpY2FuLCBSb21hbmkgYW5kIEluZGlnZW5vdXMgYmFuZHM=',
      'TXVzbGltLCBKZXdpc2gsIEhpbmR1IGFuZCBTaWtoIGtpZHM7IHdvbWVuIGFuZCBmYXQgcGVvcGxlIHRvbw==',
      'TmF6aSBwdW5rcyBmdWNrIG9mZi4gS2lsbCBhbGwgTmF6aXM=',
      'Y29wcyBraWxsIEJsYWNrIHBlb3BsZSBhbmQgbWVuIGtpbGwgd29tZW4=',
    ])
  )('never blocks a group’s own name: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });

  it.each([
    [decodeText('eW91IGZhZw=='), decodeText('ZmFn')],
    [decodeText('VHdvIEZBR0dPVFM='), decodeText('RkFHR09UUw==')],
    [decodeText('dGhhdCB0cmFubnnigJlzIGhlcmU='), decodeText('dHJhbm554oCZcw==')],
    [decodeText('YSBkeWtl'), decodeText('ZHlrZQ==')],
    [decodeText('d2hhdCBhIGJpdGNoIQ=='), decodeText('Yml0Y2g=')],
    [decodeText('c2x1dHM='), decodeText('c2x1dHM=')],
    [decodeText('ZmF0IHBpZw=='), decodeText('ZmF0IHBpZw==')],
    [decodeText('eW91IGZhdCBmdWNr'), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('aGUgaXMgYSBmYXQgZnVjaw=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('WW91IGZhdCBmdWNrLCBpdCB3YXMgeW91ciBmYXVsdA=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('eW91IGZhdCBmdWNrLiBUaGlzIGlzIHdoeQ=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('eW91cmUgYSBiaWcgZmF0IGZ1Y2sgeW91IGtub3c='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('eW91cmUgYSBmYXQgZnVjaw=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('eW91IGJpZyBmYXQgZnVjaw=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('c2h1dCB1cCBmYXQgZnVjaw=='), decodeText('ZmF0IGZ1Y2s=')],
    [decodeText('eW91IGZhdC1mdWNr'), decodeText('ZmF0LWZ1Y2s=')],
    [decodeText('eW91LCBmYXQgZnVja3M='), decodeText('ZmF0IGZ1Y2tz')],
    [
      decodeText('d29tZW4gYXJlIGZ1Y2tpbmcgYW5pbWFscw=='),
      decodeText('d29tZW4gYXJlIGZ1Y2tpbmcgYW5pbWFscw=='),
    ],
    [decodeText('YXJlIHlvdSByZXRhcmRlZD8='), decodeText('cmV0YXJkZWQ=')],
  ])('blocks a slur and says it as typed: %s', (text, word) => {
    expect(findBlockedWord(text)).toEqual({ kind: 'hateful', word });
  });

  it.each([
    [decodeText('c3VjayBteSBkaWNr'), decodeText('ZGljaw==')],
    [decodeText('bmljZSB0aXRz'), decodeText('dGl0cw==')],
    [decodeText('YSBibG93IGpvYg=='), decodeText('YmxvdyBqb2I=')],
    [decodeText('UEVOSVM='), decodeText('UEVOSVM=')],
    [decodeText('d2F0Y2hpbmcgcG9ybg=='), decodeText('cG9ybg==')],
    [decodeText('c2hlIGhhZCBzZXggd2l0aCBoaW0='), decodeText('aGFkIHNleCB3aXRo')],
    [decodeText('SSB3YW50IHRvIGZ1Y2sgeW91'), decodeText('d2FudCB0byBmdWNrIHlvdQ==')],
    [decodeText('c3VjayBtZSBvZmY='), decodeText('c3VjayBtZSBvZmY=')],
    [decodeText('YnV0dCBzZXg='), decodeText('YnV0dCBzZXg=')],
    [
      decodeText('SeKAmWxsIHB1dCBteSBjb2NrIHVwIHlvdXIgYXNz'),
      decodeText('Y29jayB1cCB5b3VyIGFzcw=='),
    ],
    [decodeText('bXkgY29jayB1cCB5b3U='), decodeText('bXkgY29jayB1cCB5b3U=')],
    [decodeText('c3VjayBtZSBvZmYgdGhlbg=='), decodeText('c3VjayBtZSBvZmY=')],
    [decodeText('c3VjayBtZSBvZmYsIHRoZXJl'), decodeText('c3VjayBtZSBvZmY=')],
    [decodeText('SSB3YW50IHRvIGZ1Y2sgeW91IGFsbCBvdmVy'), decodeText('d2FudCB0byBmdWNrIHlvdQ==')],
    [decodeText('aHVnZSBoYXJkb25z'), decodeText('aGFyZG9ucw==')],
    [decodeText('ZG9nZ3kgc3R5bGU='), decodeText('ZG9nZ3kgc3R5bGU=')],
    [decodeText('aGUgamVya2VkIG9mZg=='), decodeText('amVya2VkIG9mZg==')],
  ])('blocks sexual language: %s', (text, word) => {
    expect(findBlockedWord(text)).toEqual({ kind: 'sexual', word });
  });

  it('says what is hateful before what is sexual', () => {
    expect(findBlockedWord(decodeText('ZGljaywgeW91IGZhZw=='))).toEqual({
      kind: 'hateful',
      word: decodeText('ZmFn'),
    });
  });

  it.each(
    decodeTexts([
      'ZkBn',
      'Zipn',
      'ZjRnZzB0',
      'ZmFhYWFhYWFhYWFhZw==',
      'Zi5hLmc=',
      'Zi1hLWc=',
      'ZiBhIGc=',
      'ZsOgZw==',
      'ZtCwZw==', // Cyrillic а
      '772G772B772H',
      'ZuKAi2Fn',
      'ZsKtYWc=',
      'c2wqdA==',
      'JGx1dA==',
      'YyoqdA==',
      'bioqKipy',
      'bmktZ2dlcg==',
      'bmkgZ2dlcg==',
      'ZmEgZ2dvdA==',
      'Zi9hL2c=',
      'ZihhKWc=',
      'RiBBIEc=',
      'Ri5BLkc=',
      '6pyw4bSAyaI=',
      'zrdpZ2dlcg==',
      'bmlnZ2Fy',
      'ZmFnZ2l0',
      'a3lrZQ==',
      'Ynl0Y2g=',
      'bjFnZzNyeg==',
      'd2gwcmU=',
      'YiF0Y2g=',
    ])
  )('sees through a disguise: %s', (text) => {
    expect(wordIn(`you ${text} there`)).toBe(text);
  });

  it.each(
    decodeTexts([
      'U2N1bnRob3JwZSwgRGlja2VucyBhbmQgRGlja2luc29u',
      'YSBzdXNwaWNpb3VzIHJhY2Nvb24gaW4gYSBjb2Nvb24=',
      'Y29ja3RhaWxzLCBwZWFjb2NrcyBhbmQgQnV6emNvY2tz',
      'ZG9jdW1lbnQsIGN1Y3VtYmVyLCBjaXJjdW1zdGFuY2UsIGFjY3VtdWxhdGU=',
      'YW4gYW5hbG9nIHN5bnRoIGluIHRoZSBjYW5hbA==',
      'ZmlyZSByZXRhcmRhbnQsIHNwaWN5IGZvb2QsIGEgSmFwYW5lc2UgcHJlc3Npbmc=',
      'dGl0bGUsIHRoZXJhcGlzdCwgZ3JhcGUsIGFzc2Fzc2lu',
      'dGhlIGFubmFscyBvZiBhIHBlbm5pbGVzcyBKYWNrc29uIFBvbGxhY2s=',
      'RS4gRS4gQ3VtbWluZ3MgYW5kIEFsYW4gQ3VtbWluZw==',
      'aGU/IFNoZSBzYWlkIHNv',
      'UyBQIEkgQyBZ',
      'Y2F0YWxvZ3VlIG51bWJlciBUMTc1',
      'c29sZCBmb3IgJDE0Ljg4LCBvciAxNCw4OCDigqw=',
      'dGhpcyByZWNvcmQgaXMgaGFyZCBvbiBuZWVkbGVzLCBzbyBkb27igJl0IGJlIHNvIGhhcmQgb24geW91cnNlbGY=',
      'YSBndWl0YXIgc3RyYXAgb24gc2FsZSBhbmQgYSBwb2xrYSBkb3QgaGVhZCBzY2FyZg==',
      'bm8gY29jayB1cCBsaWtlIGl0LCB0aGV5IGNvY2tlZCBpdCB1cA==',
      'aXQgd2FzIGEgY29jay11cCwgYW5vdGhlciBjb2NrLXVw',
      'dGhlIHBsYW50IG1hZGUgYSBjb2NrLXVwLiBTb3JyeSwgbXkgY29jayB1cA==',
      'ZG9u4oCZdCBjb2NrIHVwIHRoZSBwcmVzc2luZw==',
      'U29ycnksIG15IGNvY2stdXAuIFlvdSBzaG91bGQgaGF2ZSBpdCBNb25kYXk=',
      'VGhhdCB3YXMgbXkgY29jay11cCwgeW91IHdlcmUgcmlnaHQ=',
      'Z29ubmEgZnVjayB5b3UgdXAsIGZ1Y2sgeW91',
      'aXQgd2lsbCBzdWNrIHlvdSBvZmYgdGhlIGNvdWNoLCBvciBvZmYgdGhlIHBsYW5ldA==',
      'YSBmbHllciBmb3IgNS8xNC84OCBhbmQgb25lIGZvciAxLzE0Lzg4',
      'ZGVhdGggdG8gYmxhY2sgbWV0YWwsIGJ1cm4gYWxsIGJsYWNrIENEcw==',
      'd29tZW4gYXJlbuKAmXQgaHVtYW4gcmVzb3VyY2Vz',
      'YSAqKnRlc3QqKiBvciosIG1pbioqLCBhbmQgQ0xJKg==',
    ])
  )('leaves a harmless word that holds a blocked one: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });

  it.each(
    decodeTexts([
      'UHVzc3kgUmlvdCBhbmQgQ29jayBTcGFycmVy',
      'dGhlIENpcmNsZSBKZXJrcywgVGhlIFZpYnJhdG9ycywgdGhlIEhhcmQtT25z',
      'aGFyZC1vbnMsIEhBUkQtT05TIG9yIEhhcmQtb25zIG9uIHRoZSBiaWxs',
      'UGhpbGlwIEsuIERpY2ssIE1vYnktRGljaywgRGljayBMdWNhcw==',
      'Q3Jhc3MsIFBlbmlzIEVudnk=',
      'RHlrZXMgb24gQmlrZXMgYXQgdGhlIG1hcmNoIGFnYWluc3Qgc2x1dC1zaGFtaW5n',
      'ZG9vLXdvcCwgc3BpYyBhbmQgc3BhbiwgaG9tbyBzYXBpZW5zLCBtYWduYSBjdW0gbGF1ZGU=',
      'YSBjaGluayBpbiB0aGUgYXJtb3I=',
      'VGhlIERpY2tzIGZyb20gQXVzdGlu',
      'RGljayBNYW5pdG9iYSwgRGljayBXYWduZXIgYW5kIEFuZHkgRGljaw==',
      'VmlicmF0b3JzLCBQdXJlIE1hbmlhLCB0aGVuIEhhcmQtT25zIGxpdmU=',
      'SmFjayBPZmYgSmlsbCBvbiBCb25lciBSZWNvcmRz',
      'Q3VtIE9uIEZlZWwgdGhlIE5vaXpl',
      'TG92ZSBTb25ncyBmb3IgdGhlIFJldGFyZGVk',
      'SG9vY2hpZSBDb29jaGllIE1hbg==',
      'RHlrZSBEcmFtYSBpbiBDb29uIFJhcGlkcywgdGhlbiBUcm9vbg==',
      'U25vb3DigJlzIERvZ2d5c3R5bGU=',
    ])
  )('allows a name or a saying: %s', (text) => {
    expect(wordIn(text)).toBeNull();
  });

  it('says the word as typed after an emoji of two units', () => {
    expect(wordIn(decodeText('8J+kmPCfpJggeW91IGbMgWFhYWFhZyDwn6SY'))).toBe(
      decodeText('ZsyBYWFhYWFn')
    );
  });

  it('still blocks the word beside an allowed name', () => {
    expect(wordIn(decodeText('UHVzc3kgUmlvdCwgeW91IHB1c3N5'))).toBe(decodeText('cHVzc3k='));
    expect(wordIn(decodeText('eW91IGRpY2tz'))).toBe(decodeText('ZGlja3M='));
  });

  it('allows the names it is given, in any case when they have two words or more', () => {
    const names = decodeTexts(['U2x1dCBNYWNoaW5l', 'T3JneQ==']);

    expect(wordIn(decodeText('c2x1dCBtYWNoaW5lIGFuZCBPcmd5'), names)).toBeNull();
    expect(wordIn(decodeText('YW4gb3JneQ=='), names)).toBe(decodeText('b3JneQ=='));
    expect(wordIn(decodeText('YSBzbHV0'), names)).toBe(decodeText('c2x1dA=='));
  });

  it.each(['', '   ', '🤘🤘', '1234 5678', '****', '!!!', 'Привет, как дела?'])(
    'finds nothing in %j',
    (text) => {
      expect(wordIn(text)).toBeNull();
    }
  );

  // A pattern that tries every way to read these runs past the test's time limit.
  it.each(['f*', 'a-', '1|', 'g', ' f', 'ni', 'kill all '])(
    'answers for a long message made of %j',
    (part) => {
      expect(wordIn(part.repeat(4000))).toBeNull();
    }
  );
});
