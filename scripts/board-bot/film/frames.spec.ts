/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { frameList } from './frames';

describe('frameList', () => {
  it('shows each frame until the next was taken', () => {
    const frames = [
      { file: 'a.jpeg', at: 1000 },
      { file: 'b.jpeg', at: 1040 },
      { file: 'c.jpeg', at: 1540 },
    ];

    expect(frameList(frames, 1600)).toBe(
      [
        "file 'a.jpeg'\nduration 0.040",
        "file 'b.jpeg'\nduration 0.500",
        "file 'c.jpeg'\nduration 0.060",
        // ffmpeg passes over the last duration, unless its frame is named once more.
        "file 'c.jpeg'\n",
      ].join('\n')
    );
  });

  it('refuses a film with nothing on it', () => {
    expect(() => frameList([], 1000)).toThrow('Nothing was filmed');
  });
});
