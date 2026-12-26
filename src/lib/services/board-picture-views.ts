/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardPictureFilePath } from '@/lib/board/board-paths';
import type { BoardPicturePart } from '@/lib/board/board-paths';
import type { BoardMessageStanding } from '@/lib/board/board-see-message';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import type {
  BoardPictureRecord,
  BoardPictureSongView,
  BoardPictureView,
} from '@/lib/types/domain/board-picture';

import { boardAttachmentCdnUrl } from './board-attachment-views';
import { boardPictureSongs } from './board-picture-songs';

/**
 * A message's pictures as one reader is shown them (ADR-0039). The files of
 * a public message are on the CDN. Any other picture is read from a board
 * address that answers its message's readers only, as an attachment is.
 */

const viewOf = (
  { id, alt, songFileId, copyKey, cardKey, width, height }: BoardPictureRecord,
  message: BoardMessageStanding,
  songs: ReadonlyMap<string, BoardPictureSongView>
): BoardPictureView[] => {
  if (copyKey === null) {
    return [];
  }

  const addressOf = (key: string, part: BoardPicturePart): string =>
    boardAttachmentCdnUrl(message, key) ?? boardPictureFilePath(id, part);
  const url = addressOf(copyKey, 'copy');

  return [
    {
      id,
      alt,
      url,
      cardUrl: cardKey === null ? url : addressOf(cardKey, 'card'),
      width,
      height,
      song: (songFileId !== null && songs.get(songFileId)) || null,
    },
  ];
};

const songsOf = (pictures: BoardPictureRecord[]): Promise<Map<string, BoardPictureSongView>> =>
  boardPictureSongs(pictures.flatMap(({ songFileId }) => songFileId ?? []));

/**
 * The pictures of one message, as it is stored now.
 *
 * @param pictures - The ones it was posted with.
 */
export const boardPictureViewsOf = async (
  message: BoardMessageStanding,
  pictures: BoardPictureRecord[]
): Promise<BoardPictureView[]> => {
  const songs = await songsOf(pictures);

  return pictures.flatMap((picture) => viewOf(picture, message, songs));
};

/** The pictures each of these messages was posted with, by message id. */
export const boardPictureViewsFor = async (
  messages: Array<BoardMessageStanding & { id: string }>
): Promise<Map<string, BoardPictureView[]>> => {
  const pictures = await BoardPictureRepository.findByMessageIds(messages.map(({ id }) => id));
  const songs = await songsOf(pictures);

  return new Map(
    messages.map((message) => [
      message.id,
      pictures
        .filter(({ messageId }) => messageId === message.id)
        .flatMap((picture) => viewOf(picture, message, songs)),
    ])
  );
};
