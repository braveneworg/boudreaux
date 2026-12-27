/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** One picture of a film: a file in the film's folder, and when it was taken. */
export interface Picture {
  file: string;
  /** In milliseconds. */
  at: number;
}

/**
 * The list ffmpeg makes a film from: each picture, for as long as passed
 * until the next, so the film runs at the speed of what happened however
 * fast the pictures came. @throws When there are none.
 */
export const pictureList = (pictures: readonly Picture[], endedAt: number): string => {
  const last = pictures.at(-1);
  if (!last) throw new Error('Nothing was filmed');
  const shown = pictures.map(({ file, at }, index) => {
    const until = pictures.at(index + 1)?.at ?? endedAt;
    return `file '${file}'\nduration ${((until - at) / 1000).toFixed(3)}`;
  });
  return [...shown, `file '${last.file}'\n`].join('\n');
};
