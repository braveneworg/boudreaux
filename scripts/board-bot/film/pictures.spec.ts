/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { pictureList } from './pictures';

describe('pictureList', () => {
  it('shows each picture until the next was taken', () => {
    const pictures = [
      { file: 'a.jpeg', at: 1000 },
      { file: 'b.jpeg', at: 1040 },
      { file: 'c.jpeg', at: 1540 },
    ];

    expect(pictureList(pictures, 1600)).toBe(
      [
        "file 'a.jpeg'\nduration 0.040",
        "file 'b.jpeg'\nduration 0.500",
        "file 'c.jpeg'\nduration 0.060",
        // ffmpeg passes over the last duration, unless its picture is named once more.
        "file 'c.jpeg'\n",
      ].join('\n')
    );
  });

  it('refuses a film with nothing on it', () => {
    expect(() => pictureList([], 1000)).toThrow('Nothing was filmed');
  });
});
