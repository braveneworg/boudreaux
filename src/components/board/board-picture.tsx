/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import Image from 'next/image';

import type { BoardPictureWrap } from '@/lib/constants/board-pictures';
import type { BoardPictureView } from '@/lib/types/domain/board-picture';
import { cn } from '@/lib/utils';

import { boardPictureClass, boardPictureSize } from './board-picture-layout';
import { BoardPicturePlayer } from './board-picture-player';

interface BoardPictureProps {
  /** `undefined` for one that has been deleted since it was posted. */
  picture: BoardPictureView | undefined;
  wrap: BoardPictureWrap;
}

/** Up to this width the narrower copy is sharp enough. */
const CARD_WIDTH = 320;

/**
 * A picture in a message (ADR-0039), with the text running round it as its
 * author chose, and the song it plays in a slim player under it.
 */
export const BoardPicture = ({ picture, wrap }: BoardPictureProps) => {
  if (picture === undefined) {
    return (
      <p className="my-2 border-2 border-dashed border-black/50 px-3 py-2 text-sm text-zinc-700">
        This picture is no longer here.
      </p>
    );
  }

  const { id, url, cardUrl, alt, song } = picture;
  const size = boardPictureSize(picture, wrap);

  return (
    <figure
      data-board-picture={id}
      className={cn('overflow-hidden border-2 border-black bg-zinc-200', boardPictureClass(wrap))}
    >
      {/* Already re-encoded to the sizes it is shown at, and not always public: never optimized again. */}
      <Image
        unoptimized
        src={size.width > CARD_WIDTH ? url : cardUrl}
        alt={alt}
        {...size}
        className="block h-auto max-w-full"
      />
      {song !== null && <BoardPicturePlayer key={song.id} song={song} />}
    </figure>
  );
};
