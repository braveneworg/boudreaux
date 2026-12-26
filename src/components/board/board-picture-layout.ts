/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardPictureWrap } from '@/lib/constants/board-pictures';

/**
 * How a picture is laid out in a message, the same in the editor as on the
 * board. Whatever holds the message is a `@container`: in a narrow one the
 * text has no room beside a picture, so each picture takes a line of its own.
 */

/** The tallest a picture is drawn, by whether text runs beside it. */
const TALLEST = { beside: 320, alone: 448 } as const;

/** Where the picture sits, and where the text goes. */
export const boardPictureClass = (wrap: BoardPictureWrap): string => {
  switch (wrap) {
    case 'left':
      return 'my-2 w-fit max-w-full @md:float-left @md:clear-left @md:mt-1 @md:mr-4 @md:max-w-[48%]';
    case 'right':
      return 'my-2 w-fit max-w-full @md:float-right @md:clear-right @md:mt-1 @md:ml-4 @md:max-w-[48%]';
    case 'none':
      return 'my-2 clear-both w-fit max-w-full';
  }
};

interface PictureSize {
  width: number;
  height: number;
}

/**
 * The size a picture is drawn at, before the page narrows it: its own, or
 * smaller so it is not too tall. It is given to the `<img>`, so the browser
 * leaves the right room and nothing moves when the picture loads.
 */
export const boardPictureSize = (
  { width, height }: { width: number | null; height: number | null },
  wrap: BoardPictureWrap
): PictureSize => {
  const tallest = wrap === 'none' ? TALLEST.alone : TALLEST.beside;
  // One whose size was never read is given a square, which it then outgrows or does not fill.
  if (!width || !height) {
    return { width: tallest, height: tallest };
  }

  const scale = Math.min(1, tallest / height);

  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};
