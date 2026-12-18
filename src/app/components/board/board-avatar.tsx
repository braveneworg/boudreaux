/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { GravatarAvatar } from '@/components/gravatar-avatar';
import type { BoardAuthor } from '@/lib/types/domain/board';
import { cn } from '@/lib/utils';

/** The sizes an avatar is drawn at, as classes the stylesheet can see. */
const SIZE_CLASS = new Map<number, string>([
  [28, 'size-7'],
  [30, 'size-7.5'],
  [32, 'size-8'],
  [40, 'size-10'],
]);

interface BoardAvatarProps {
  /** Whose avatar; `null` for a member who was removed from the board. */
  author: BoardAuthor | null;
  /** The side of the square, in pixels: 28, 30, 32 or 40. */
  size: number;
  className?: string;
}

/**
 * A member's avatar as the board draws it: a square with a hard black
 * border. Decoration only: the name beside it says whose it is. A removed
 * member gets a blank square, so a row keeps its shape.
 */
export const BoardAvatar = ({ author, size, className }: BoardAvatarProps) => {
  const shape = cn('shrink-0 rounded-none border-2 border-black', SIZE_CLASS.get(size), className);

  return author === null ? (
    <span aria-hidden="true" className={cn('bg-menu-item-tan-300 block', shape)} />
  ) : (
    <GravatarAvatar hash={author.avatarHash} size={size * 2} alt="" className={shape} />
  );
};
