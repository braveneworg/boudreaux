/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { plainFileName } from './plain-file-name';

describe('plainFileName', () => {
  it('keeps an ordinary name as it is', () => {
    expect(plainFileName('Live set (2026).mp4')).toBe('Live set (2026).mp4');
  });

  it.each([
    ['a path', '../../etc/passwd', '....etcpasswd'],
    ['a Windows path', 'C:\\clips\\set.mp4', 'C:clipsset.mp4'],
    ['a control character', 'set\u0000.mp4', 'set.mp4'],
    ['a direction override', '\u202E4pm.tes', '4pm.tes'],
  ])('strips %s', (_what, given, kept) => {
    expect(plainFileName(given)).toBe(kept);
  });

  it('trims what is left', () => {
    expect(plainFileName('  set.mp4 ')).toBe('set.mp4');
  });

  it.each(['', '   ', '/\\'])('names a file that is left with nothing: %j', (given) => {
    expect(plainFileName(given)).toBe('file');
  });
});
