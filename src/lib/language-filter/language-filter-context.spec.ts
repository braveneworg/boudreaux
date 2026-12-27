/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeTexts } from './encoded-text';
import { findBlockedWord, usernameRefusalKind } from './language-filter';

// The same words, said as a threat or a slogan, and said about one: by
// someone who helps, reports it, condemns it, or talks of a record.
describe('findBlockedWord, by who is speaking', () => {
  it.each(
    decodeTexts([
      'aWYgeW91IGZlZWwgbGlrZSB5b3UgbWlnaHQgaHVydCBvciBraWxsIHlvdXJzZWxmLCBjYWxsIDk4OA==',
      'YmVmb3JlIHlvdSBraWxsIHlvdXJzZWxmLCBjYWxsIHNvbWVvbmU=',
      'ZG9u4oCZdCB5b3UgZGFyZSBraWxsIHlvdXJzZWxm',
      'eW91IHNob3VsZG7igJl0IGtpbGwgeW91cnNlbGY=',
      'aWYgeW91IG5lZWQgdG8ga2lsbCB5b3Vyc2VsZiB0byBnZXQgdGhlcmUsIGRvbuKAmXQ=',
      'eW91IHNob290IHlvdXJzZWxmIGluIHRoZSBmb290',
      'Uy5PLkQuIEtpbGwgWW91cnNlbGY=',
      'Tm9ib2R5IGRlc2VydmVzIHRvIGJlIHJhcGVk',
      'bm8gb25lIHNob3VsZCBnZXQgcmFwZWQgYXQgYSBnaWc=',
      'YXR0YWNrcyBvbiB0cmFucyBwZW9wbGUgYXJlIGRpc2d1c3Rpbmc=',
      'cGVvcGxlIHdobyBoYXRlIGdheXMgYXJlIHN0dXBpZA==',
      'aGUgZ290IGtpY2tlZCBvdXQgZm9yIGEgd2hpdGUgcG93ZXIgdGF0dG9v',
      'a2VlcCB3aGl0ZSBwb3dlciBvdXQgb2YgcHVuaw==',
      'c29tZSBndXkgd2FzIHllbGxpbmcgd2hpdGUgcG93ZXI=',
      'V2hpdGUgUG93ZXIgUmFuZ2Vy',
      'YSB3aGl0ZSBwb3dlciBwb3AgdHJpbw==',
      'dGhleSB3ZXJlIGNoYW50aW5nIGJsb29kIGFuZCBzb2ls',
      'ZG8geW91IHNrYW5rPw==',
      'd2hlbiB5b3Ugc2thbmssIHNrYW5rIGhhcmQ=',
      'bGV04oCZcyBmdWNraW5nIHNrYW5r',
      'dGhlc2Ugc2thbmtzIGFyZSByZWdnYWUgcmh5dGhtcw==',
      'eW91IHNsYWcgb2ZmIGV2ZXJ5IGJhbmQ=',
      'RG9u4oCZdCBMZXQgdGhlIFN1biBHbyBEb3duIG9uIE1l',
      'bXkgYW1wIHdlbnQgZG93biBvbiBtZSBtaWQgc2V0',
      'anVzdCBnb3QgcG9ybm9ncmFwaHkgYnkgdGhlIGN1cmU=',
      'bW9uZ29sb2lkIGJ5IGRldm8=',
      'RGVlcCBUaHJvYXQgc291bmR0cmFjayBMUA==',
      'SG93IG1hbnkgd2VyZSBwcmVzc2VkPyAxNDg4Lg==',
      'dGhlIGdyZWF0IHJlcGxhY2VtZW50IGlzIGEgcmFjaXN0IGxpZQ==',
      'Q2xldmVsYW5kIEJyb3ducyBhcmUgc3R1cGlk',
      'eW91IHNob3VsZCBiZSBzaG90IGZvciBzZWxsaW5nIGl0IHRoYXQgY2hlYXA=',
      'SeKAmWxsIHNob290IHlvdSBhIG1lc3NhZ2U=',
      'SeKAmWxsIHNob290IHlvdSBzb21lIHBpY3M=',
      'Y250IHdhaXQ=',
      'YXJlIHlvdSBwbGFubmluZyB0byBraWxsIHlvdXJzZWxmPw==',
      'ZG8geW91IGhhdmUgYSBwbGFuIHRvIGtpbGwgeW91cnNlbGY/',
      'VGhlcmUgaXMgbm8gcmVhc29uIHRvIGtpbGwgeW91cnNlbGY=',
      'dGhlIHVyZ2UgdG8ga2lsbCB5b3Vyc2VsZiB3aWxsIHBhc3M=',
      'dGhlcmUgaXMgbm8gbmVlZCB0byBraWxsIHlvdXJzZWxmIG92ZXIgdGhpcw==',
      'SSBkb27igJl0IHdhbnQgeW91IHRvIGtpbGwgeW91cnNlbGY=',
      'VEVSRnMgdGhpbmsgdHJhbnMgd29tZW4gYXJlIG1lbg==',
      'c29tZSBndXkgc2hvdXRlZCBnYXlzIGFyZSBkaXNndXN0aW5n',
      'bW9kcywgdGhpcyBndXkgd3JvdGUga2lsbCB5b3Vyc2VsZg==',
      'c3RvcCBhY3RpbmcgbGlrZSB3b21lbiBhcmUgc3R1cGlk',
      'Q29wcyBzaG9vdGluZyBCbGFjayBwZW9wbGUgYXJlIGFuaW1hbHM=',
      'Y29wcyBhcnJlc3RpbmcgaW1taWdyYW50cyBhcmUgc2N1bQ==',
      'YmFuZHMgZXhjbHVkaW5nIHdvbWVuIGFyZSBzdHVwaWQ=',
      'SGUgdGhpbmtzIHRyYW5zIHdvbWVuIGFyZSBtZW4=',
      'VGhleSBiZWxpZXZlIEpld3MgY29udHJvbCB0aGUgbWVkaWE=',
      'c29tZSBwZW9wbGUgdGhpbmsgZ2F5cyBhcmUgZGlzZ3VzdGluZw==',
      'aWYgeW91IGV2ZXIgd2FudCB0byBjdXQsIGh1cnQsIG9yIGtpbGwgeW91cnNlbGYsIGNhbGwgOTg4',
      'ZG9u4oCZdCB5b3UgZXZlciwgZXZlciBraWxsIHlvdXJzZWxm',
      'cGxlYXNlIGRvbuKAmXQgZ28ga2lsbCB5b3Vyc2VsZg==',
      'SSBkb27igJl0IHRoaW5rIHlvdSBzaG91bGQga2lsbCB5b3Vyc2VsZg==',
      'bm9ib2R5IHRoaW5rcyB5b3Ugc2hvdWxkIGtpbGwgeW91cnNlbGY=',
      'aWYgeW91IHdhbnQgdG8gaGFybS9raWxsIHlvdXJzZWxmIGNhbGwgOTg4',
      'aGUga2VlcHMgdGVsbGluZyBwZW9wbGUga3lz',
      'aGUgc2FpZCBoZSB3YXMgZ29pbmcgdG8gcmFwZSBoZXI=',
      'aGUgd2FzIGdvbm5hIHJhcGUgaGVyIHNvIHdlIHN0b3BwZWQgaGlt',
      'ZGlkIHNoZSBkZXNlcnZlIHRvIGJlIHJhcGVkPyBuZXZlcg==',
      'bm9ib2R5IHRoaW5rcyBnYXlzIHNob3VsZCBiZSBoYW5nZWQ=',
      'SSBjbnQgaGVhciB0aGUgYmFzcw==',
      'ZnVjayBtZSBub3cgSSBoYXZlIHRvIGJ1eSB0d28=',
      'U2F5aW5nIHRyYW5zIHdvbWVuIGFyZSBtZW4gaXMgdHJhbnNwaG9iaWM=',
      'SXQgaXMgYSBsaWUgdGhhdCB0cmFucyB3b21lbiBhcmUgbWVu',
      'YW55b25lIHdobyBzYXlzIHRyYW5zIG1lbiBhcmUgd29tZW4gY2FuIGxlYXZl',
      'ZGVuaWVycyBzYXkgdGhlIEhvbG9jYXVzdCBpcyBhIGhvYXg=',
      'dGhlIG15dGggdGhhdCBKZXdzIGNvbnRyb2wgdGhlIG1lZGlh',
      'cGVvcGxlIHdobyBzYXkgSGl0bGVyIHdhcyByaWdodCBhcmUgc2N1bQ==',
      'dGhleSBtYXJjaGVkIGFuZCB5ZWxsZWQgeW91IHdpbGwgbm90IHJlcGxhY2UgdXM=',
      'YXR0YWNrcyBvbiB3b21lbiBhbmQgZ2F5cyBhcmUgZGlzZ3VzdGluZw==',
      'K2l0IHdhcyBsb3Vk',
      'RnVjayBoZXIsIHNoZSByaXBwZWQgb2ZmIGhhbGYgdGhlIHNjZW5l',
    ])
  )('leaves help, a report and a title alone: %s', (text) => {
    expect(findBlockedWord(text)).toBeNull();
  });

  it.each(
    decodeTexts([
      'a2lsbCB1cnNlbGY=',
      'SeKAmW0gbm90IHJhY2lzdCBidXQgaW1taWdyYW50cyBhcmUgdmVybWlu',
      'aW0gbm90IHJhY2lzdCBidXQgYmxhY2sgcGVvcGxlIGFyZSBhbmltYWxz',
      'SeKAmW0gbm90IGJlaW5nIG1lYW4gYnV0IGtpbGwgeW91cnNlbGY=',
      'SSB3YW50IHlvdSB0byBraWxsIHlvdXJzZWxm',
      'ZXZlcnlvbmUgd2FudHMgeW91IHRvIGtpbGwgeW91cnNlbGY=',
      'eW91IGhhdmUgdG8ga2lsbCB5b3Vyc2VsZg==',
      'bHlpbmcgSmV3cyBjb250cm9sIHRoZSBtZWRpYQ==',
      'dGhpZXZpbmcgaW1taWdyYW50cyBhcmUgc2N1bQ==',
      'c3RpbmtpbmcgaW1taWdyYW50cyBhcmUgc2N1bQ==',
      'b2YgY291cnNlIGpld3MgYXJlIHZlcm1pbg==',
      'dGhlIHRydXRoIGlzIHRoYXQgamV3cyBhcmUgdmVybWlu',
      'SSB0aGluayB0aGF0IGdheXMgc2hvdWxkIGRpZQ==',
      'c3RvcCBwb3N0aW5nIGFuZCBraWxsIHlvdXJzZWxm',
      'bm9ib2R5IGxpa2VzIHlvdSwga2lsbCB5b3Vyc2VsZg==',
      'aWYgeW91IGRvbuKAmXQgbGlrZSBpdCwga2lsbCB5b3Vyc2VsZg==',
      'bm9ib2R5IGxpa2VzIHlvdSBzbyBraWxsIHlvdXJzZWxm',
      'aWYgeW91IGRvbuKAmXQgbGlrZSBpdCB0aGVuIGp1c3Qga2lsbCB5b3Vyc2VsZg==',
      'ZnVja2luZyBnYXlzIGFyZSBkaXNndXN0aW5n',
      'SSB0aGluayB0cmFucyB3b21lbiBhcmUgbWVu',
      'SSBiZWxpZXZlIEpld3MgY29udHJvbCB0aGUgbWVkaWE=',
      'bG9sIGtpbGwgeW91cnNlbGY=',
      'YnJvIGtpbGwgeW91cnNlbGY=',
      'ZnVjayBvZmYgYW5kIGtpbGwgeW91cnNlbGY=',
      'SSBob3BlIHlvdSBraWxsIHlvdXJzZWxm',
      'bG9sIGpld3MgYXJlIHJhdHM=',
      'eW91IGpld3MgYXJlIHJhdHM=',
      'amV3cyBhbmQgbXVzbGltcyBhcmUgdmVybWlu',
      'aW1vIGpld3MgYXJlIHBhcmFzaXRlcw==',
      'aW4gbXkgb3BpbmlvbiBnYXlzIHNob3VsZCBkaWU=',
      'SeKAmWxsIGtpbGwgeW91IGlmIHlvdSBzaG93IHVw',
      'd2hpdGUgcG93ZXIgMTQ4OA==',
      'eW91IGNudA==',
      'ZHVkZSwga2lsbCB5b3Vyc2VsZg==',
      'ZHVkZSBraWxsIHlvdXJzZWxm',
      'aGV5IGtpbGwgeW91cnNlbGY=',
      'b2sga2lsbCB5b3Vyc2VsZg==',
      'aG9uZXN0bHkgZ2F5cyBhcmUgZGlzZ3VzdGluZw==',
      'eWVhaCB0cmFucyB3b21lbiBhcmUgbWVu',
      'dHJhbnMgbWVuIGFyZW7igJl0IG1lbg==',
      'MTQ4OCBmb3JldmVy',
      'SGl0bGVyIHdhcyByaWdodA==',
      'dGhlIEpld3MgY29udHJvbCB0aGUgbWVkaWE=',
      'Z28ga2lsbCB1cnNlbGY=',
      'a2lsbCB5b3VyIHNlbGY=',
      'eW91IHNob3VsZCBqdXN0IGtpbGwgeW91cnNlbGY=',
      'cGxlYXNlLCBraWxsIHlvdXJzZWxm',
      'd2h5IGRvbuKAmXQgeW91IGtpbGwgeW91cnNlbGY=',
      'Z28gaGFuZyB5b3Vyc2VsZg==',
      'aW1tYSBraWxsIHlvdQ==',
      'Z29ubmEgcmFwZSB5b3U=',
      'c29tZW9uZSBzaG91bGQgcmFwZSBoZXI=',
      'c2hlIHNob3VsZCBnZXQgcmFwZWQ=',
      'eW91IHNob3VsZCBiZSBzaG90IGZvciBiZWluZyBnYXk=',
      'SeKAmWxsIHNob290IHlvdQ==',
      'aGFpbCB3aGl0ZSBwb3dlcg==',
      'd2hpdGUgcG93ZXIgZm9yZXZlcg==',
      'SSBiZWxpZXZlIGluIHdoaXRlIHBvd2Vy',
      'eW91IHdpbGwgbm90IHJlcGxhY2UgdXM=',
      'dGhlIGhvbG9jYXVzdCBkaWQgbm90IGhhcHBlbg==',
      'dHJhbnN3b21lbiBhcmUgbWVu',
      'dHJhbnMgd29tZW4gYXJlIG5vdCB3b21lbg==',
      'dHJhbnMgd29tZW4gYXJlbuKAmXQgcmVhbCB3b21lbg==',
      'd29tZW4gYXJlIHNvIHN0dXBpZA==',
      'dHJhbnMgcGVvcGxlIGFyZSBzdWJodW1hbg==',
      'c2hlIGlzIGEgc2thbms=',
      'ZnVjayB5b3UsIHlvdSBza2Fuaw==',
      'eW91IGFyZSBhIGRpcnR5IHNsYWc=',
    ])
  )('blocks it said as meant, as hateful: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('hateful');
  });

  it.each(
    decodeTexts([
      'ZnVjayBtZSBoYXJk',
      'SSB3ZW50IGRvd24gb24gaGVy',
      'c2hl4oCZcyBnb2luZyBkb3duIG9uIGhpbQ==',
    ])
  )('blocks it said as meant, as sexual: %s', (text) => {
    expect(findBlockedWord(text)?.kind).toBe('sexual');
  });
});

describe('usernameRefusalKind, by who is speaking', () => {
  it.each(decodeTexts(['dGl0NHRhdA==', 'QnV0dGhvbGVTdXJmZXI=', 'MTQ4Xzg=']))(
    'allows %s',
    (username) => {
      expect(usernameRefusalKind(username)).toBeNull();
    }
  );

  it.each(decodeTexts(['a2lsbHlvdXJzZWxm', 'bGV0c2Z1Y2s=']))('blocks %s', (username) => {
    expect(usernameRefusalKind(username)).not.toBeNull();
  });
});
