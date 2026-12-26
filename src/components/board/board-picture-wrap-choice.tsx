/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { BOARD_PICTURE_WRAPS, toBoardPictureWrap } from '@/lib/constants/board-pictures';
import type { BoardPictureWrap } from '@/lib/constants/board-pictures';
import { cn } from '@/lib/utils';

/** How each wrap is named, by where the words go. */
export const boardPictureWrapLabel = (wrap: BoardPictureWrap): string => {
  switch (wrap) {
    case 'left':
      return 'Text on the right';
    case 'right':
      return 'Text on the left';
    case 'none':
      return 'On its own line';
  }
};

interface BoardPictureWrapSketchProps {
  wrap: BoardPictureWrap;
  className?: string;
}

const LINE = 'fill-current';

/** The lines of text beside a picture, and the ones that close up under it. */
const linesBeside = (wrap: BoardPictureWrap): Array<[x: number, y: number, width: number]> => {
  switch (wrap) {
    case 'left':
      return [
        [19, 3, 18],
        [19, 8, 18],
        [19, 13, 15],
        [3, 20, 34],
        [3, 25, 26],
      ];
    case 'right':
      return [
        [3, 3, 18],
        [3, 8, 18],
        [3, 13, 15],
        [3, 20, 34],
        [3, 25, 26],
      ];
    case 'none':
      return [
        [3, 2, 34],
        [3, 25, 34],
      ];
  }
};

const pictureX = (wrap: BoardPictureWrap): number => (wrap === 'right' ? 24 : 3);

/** A small drawing of a message: the picture, and how the lines of text run round it. */
export const BoardPictureWrapSketch = ({ wrap, className }: BoardPictureWrapSketchProps) => (
  <svg aria-hidden="true" viewBox="0 0 40 29" className={className}>
    <rect
      x={pictureX(wrap)}
      y={wrap === 'none' ? 7 : 3}
      width={wrap === 'none' ? 34 : 13}
      height={wrap === 'none' ? 15 : 13}
      strokeWidth={1.5}
      className="fill-menu-item-pink-300 stroke-black"
    />
    {linesBeside(wrap).map(([x, y, width]) => (
      <rect key={y} x={x} y={y} width={width} height={2} className={LINE} />
    ))}
  </svg>
);

interface BoardPictureWrapChoiceProps {
  wrap: BoardPictureWrap;
  onWrapChange: (wrap: BoardPictureWrap) => void;
}

/** How the words of the message run round the picture: one of three, each drawn. */
export const BoardPictureWrapChoice = ({ wrap, onWrapChange }: BoardPictureWrapChoiceProps) => (
  <RadioGroup
    aria-label="How the text runs round it"
    value={wrap}
    onValueChange={(value) => onWrapChange(toBoardPictureWrap(value))}
    className="grid-cols-3 gap-2"
  >
    {BOARD_PICTURE_WRAPS.map((option) => (
      <label
        key={option}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-1.5 border-2 border-black bg-zinc-50 px-2 pt-2.5 pb-2 text-center text-[13px] leading-tight font-semibold text-zinc-950',
          'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black',
          'has-data-[state=checked]:bg-menu-item-yellow-200 has-data-[state=checked]:shadow-zine-sm'
        )}
      >
        <BoardPictureWrapSketch wrap={option} className="h-9 w-12.5" />
        <span className="flex items-center gap-1.5">
          <RadioGroupItem value={option} className="sr-only" />
          {boardPictureWrapLabel(option)}
        </span>
      </label>
    ))}
  </RadioGroup>
);
