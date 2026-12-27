/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText, decodeTexts } from './encoded-text';
import { hasSlurInName, usernameRefusalKind } from './language-filter';

describe('usernameRefusalKind', () => {
  it.each(
    decodeTexts([
      'YmlnZmFnZ290',
      'eFhmYWdYeA==',
      'QmlnRmFn',
      'YmlnZmFn',
      'ZmFnNjk=',
      'Zl9hX2c=',
      'bjFnZ2VyLTk5',
      'c2x1dHR5X3NhbQ==',
      'c3Vja215ZGljaw==',
      'QmlnRGljaw==',
      'YmlnX2RpY2s=',
      'cG9ybmtpbmc=',
      'd2hpdGVwb3dlcjg4',
      'dXNlcjE0ODg=',
      'c2tpbl84OF8xNDg4',
      'MTQ4OF85OQ==',
      'MTRfODhfOTk=',
      'c2tpbjE0LTg4',
      'dHJhbm55X2hhdGVy',
      'a2lsbHNwaWNz',
      'cGFraWJhc2hlcg==',
      'a2lsbGpld3M4OA==',
      'c3Vja2NvY2s=',
      'dGhpY2tkaWNr',
      'Y3VtZHVtcHN0ZXI=',
      'dG90YWxmYWc=',
      'dG90YWxmYWdnb3Q=',
      'cmVhbGZhZ2dvdA==',
      'bWV0YWxmYWdnb3Q=',
      'bG9jYWxmYWdnb3Q=',
      'YWxmYWc=',
      'bXVzdGFmYWc=',
      'bXVzdGFmYWdnb3Q=',
      'cm95YWxmYWc5OQ==',
      'ZnVja3NwaWNz',
      'ZnVja19zX3BpY3M=',
      'ZGlydHlzcGlj',
      'aG90ZGlja19waWNz',
      'c2V4eWRpY2tQaWNz',
      'dG90YWxmYTk=',
      'ZnVja3RoZXNwaWNz',
      'a2lsbGFsbHNwaWNz',
      'Z2Fzc3BpY3M=',
      'ZGVhdGh0b3NwaWNz',
      'c3BpY3Nnb2hvbWU=',
      'YmlncGVuMTU=',
    ])
  )('blocks %s, inside a longer word too', (username) => {
    expect(usernameRefusalKind(username)).not.toBeNull();
  });

  it.each(
    decodeTexts([
      'c2N1bnRob3JwZV91dGQ=',
      'cmFjY29vbjc3',
      'dHljb29u',
      'ZW1pbHktZGlja2luc29u',
      'cGVhY29jaw==',
      'Y29ja3RhaWxfaG91cg==',
      'c3VzcGljaW91cy1taW5kcw==',
      'cm9ja29mYWdlcw==',
      'c25pZ2dlcg==',
      'bGV0aXRzbm93',
      'Yml0Y2hpbl9jYW1hcm8=',
      'bmV3cG9ybm9ncmFwaGVycw==',
      'ZWVjdW1taW5ncw==',
      'Y3VtbWluZ3M=',
      'bXlkaWNrZW5z',
      'Y29vbnNraW5jYXA=',
      'cmlkZGljaw==',
      'cm9ja3NwaWNz',
      'Z2lnc3BpY3M=',
      'YmFuZHNwaWNz',
      'Y2hyaXNfcGljcw==',
      'ZGlydHlzcGljeQ==',
      'ZGlydHlzcGljZQ==',
      'Q2hyaXNQaWNz',
      'a2lkc3BpY3M=',
      'bHlyaWNzcGljcw==',
      'cHVua3NwaWNz',
      'ZG9nc3BpY3M=',
      'dHJvcGljcw==',
      'ZXBpY190b3BpY3M=',
      'a2lsbHRyYW5zcGhvYmlh',
      'a2lsbGJsYWNrc2FiYmF0aA==',
      'bXVzdGFmYTky',
      'YWxmYTk5',
      'YWxmYXJvbWVv',
      'TXVzdGFmYV85OQ==',
      'dGhld2hvcmVjb3Jkcw==',
      'b3Blbmlzc3Vlcw==',
      'ZXNvcGhhZ3Vz',
      'bWFjcm9waGFnZV85',
      'cGFraXN0YW5fcHVuaw==',
      'SmFwYW5lc2VUZWxldmlzaW9u',
      'ZnVja2ZhY2U=',
      'YmFkYXNzX3B1bms=',
      'dHJhbnNfcHVuaw==',
      'cXVlZXJjb3JlMTk4NQ==',
      'YXVzdGVyZXJldmVyc2lvbjI5MTg=',
    ])
  )('allows %s', (username) => {
    expect(usernameRefusalKind(username)).toBeNull();
  });

  it('says which kind it is', () => {
    expect(usernameRefusalKind(decodeText('cG9ybmtpbmc='))).toBe('sexual');
    expect(usernameRefusalKind(decodeText('YmlnZmFnZ290'))).toBe('hateful');
  });
});

describe('hasSlurInName', () => {
  it.each(decodeTexts(['RmFnZ290', 'bjFnZ2Vy', 'VHJhbm55IFNtaXRo', 'U3BpY3M=', 'S3VudA==']))(
    'blocks %s',
    (name) => {
      expect(hasSlurInName(name)).toBe(true);
    }
  );

  it.each(
    decodeTexts([
      'RGljaw==',
      'VmFuIER5a2U=',
      'Q29vbiBSYXBpZHM=',
      'SGFuY29jaw==',
      'S2lrZQ==',
      'Q3VtbWluZw==',
      'MTIgQ29ja2J1cm4gU3RyZWV0',
      'R2F5bG9yZA==',
      'RGlrc2hpdA==',
      'Tmd1eWVu',
      '',
    ])
  )('leaves a real name or address alone: %s', (name) => {
    expect(hasSlurInName(name)).toBe(false);
  });
});
