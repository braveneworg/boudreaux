/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardPicturePath } from '@/lib/board/board-paths';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import type {
  BoardPictureRecord,
  ReencodedBoardPictureData,
} from '@/lib/types/domain/board-picture';

import { boardReencodeAdapter } from './board-reencode-adapter';

/**
 * The re-encode of a picture (ADR-0039). The copy is what strips where and
 * on what a photo was taken. A file that turned out to be video or audio
 * fails. A picture whose re-encode settled is left as it is: one that is
 * never posted goes when its author adds enough others.
 */
export const boardPictureReencodeJob = boardReencodeAdapter<
  BoardPictureRecord,
  ReencodedBoardPictureData
>({
  kind: 'board-picture-reencode',
  noun: 'Picture',
  path: boardPicturePath,
  repository: BoardPictureRepository,
  kindOf: () => 'IMAGE',
  writtenOf: ({ kind, copyKey, cardKey, copyBytes, width, height }) =>
    kind === 'IMAGE' ? { copyKey, cardKey, copyBytes, width, height } : null,
  settle: async () => undefined,
});
