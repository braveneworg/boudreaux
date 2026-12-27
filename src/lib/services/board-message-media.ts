/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardMessagePublic, NOTHING_HIDES_IT } from '@/lib/board/board-see-message';
import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  BoardAttachmentRecord,
  BoardAttachmentView,
} from '@/lib/types/domain/board-attachment';
import type { BoardPictureRecord, BoardPictureView } from '@/lib/types/domain/board-picture';
import type {
  BoardMessageWithAuthorRecord,
  CreateBoardMessageData,
  NewBoardDescription,
} from '@/lib/types/domain/board-records';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import {
  attachmentCarrier,
  pictureCarrier,
  pictureFileKeys,
  withMessageFilesPublished,
} from './board-attachment-publishing';
import { boardAttachmentViewOf } from './board-attachment-views';
import { boardPictureViewsOf } from './board-picture-views';

/**
 * Implementation of the attachment files module, behind its interface
 * (`BoardAttachmentFiles`): what one message was posted with, an attachment
 * (ADR-0034) and pictures (ADR-0039), read, shown, published and deleted as
 * one. Nothing outside the module imports this.
 */

/** A message as it was written, with what it was posted with as a reader sees it. */
export interface BoardMessageWithMedia<Message = BoardMessageWithAuthorRecord> {
  message: Message;
  /** `null` for a message that carries none, and for one whose attachment was deleted. */
  attachment: BoardAttachmentView | null;
  /** The pictures in its body; none for a message whose pictures were deleted. */
  pictures: BoardPictureView[];
}

/** What a message was posted with, as stored. */
export interface PostedMedia {
  attachment: BoardAttachmentRecord | null;
  pictures: BoardPictureRecord[];
}

/** What a stored message was posted with. */
export const mediaOf = async (messageId: string): Promise<PostedMedia> => {
  const [[attachment], pictures] = await Promise.all([
    BoardAttachmentRepository.findByMessageIds([messageId]),
    BoardPictureRepository.findByMessageIds([messageId]),
  ]);

  return { attachment: attachment ?? null, pictures };
};

/** Run the write that shows a message with the files of its media on the CDN first. */
export const withMediaPublished = <Message extends BoardMessageWithAuthorRecord | null>(
  { attachment, pictures }: PostedMedia,
  write: () => Promise<Message>
): Promise<Message> =>
  withMessageFilesPublished(
    [
      ...(attachment === null ? [] : [attachmentCarrier(attachment)]),
      ...pictures.map(pictureCarrier),
    ],
    write
  );

/**
 * Run the write that stores a new message, with the files of its media on
 * the CDN first when it is public at once. A message is stored not hidden:
 * only its author's removal hides one, and the write refuses a removed
 * author.
 */
export const storedWithFiles = <Message extends BoardMessageWithAuthorRecord>(
  { authorId, status }: Pick<CreateBoardMessageData, 'authorId' | 'status'>,
  media: PostedMedia,
  store: () => Promise<Message>
): Promise<Message> =>
  isBoardMessagePublic({ authorId, status, ...NOTHING_HIDES_IT })
    ? withMediaPublished(media, store)
    : store();

/** What a write claims of a message's media: the draft, and each picture with what it shows. */
export const claimsOf = ({
  attachment,
  pictures,
}: PostedMedia): Pick<NewBoardDescription, 'attachmentId' | 'pictures'> => ({
  attachmentId: attachment?.id ?? null,
  pictures: pictures.map(({ id, alt, songFileId }) => ({ pictureId: id, alt, songFileId })),
});

/** A written message with its media as its reader sees it; no media beside `null`. */
export const withMediaViews = async <Message extends BoardMessageWithAuthorRecord | null>(
  message: Message,
  { attachment, pictures }: PostedMedia
): Promise<BoardMessageWithMedia<Message>> => ({
  message,
  attachment:
    message === null || attachment === null ? null : boardAttachmentViewOf(attachment, message),
  pictures: message === null ? [] : await boardPictureViewsOf(message, pictures),
});

/** The files of what several messages were posted with. */
export const fileKeysOf = ([attachments, pictures]: [
  BoardAttachmentRecord[],
  BoardPictureRecord[],
]): string[] => [...attachments.flatMap(attachmentFileKeys), ...pictures.flatMap(pictureFileKeys)];

/** The files of everything these messages were posted with. */
export const keysOfMessages = async (messageIds: string[]): Promise<string[]> =>
  fileKeysOf(
    await Promise.all([
      BoardAttachmentRepository.findByMessageIds(messageIds),
      BoardPictureRepository.findByMessageIds(messageIds),
    ])
  );

/** The files of everything an author posted in approved messages that are not archived. */
export const approvedKeysOf = async (userId: string): Promise<string[]> =>
  fileKeysOf(
    await Promise.all([
      BoardAttachmentRepository.findApprovedByAuthor(userId),
      BoardPictureRepository.findApprovedByAuthor(userId),
    ])
  );

/**
 * Delete an attachment and every file it has. The files go only once the
 * attachment is gone, so one that could not be deleted still plays. Never
 * throws: it follows a removal that is already written.
 */
const discard = (attachment: BoardAttachmentRecord): Promise<void> =>
  boardAttachmentCleanup(async () => {
    await BoardAttachmentRepository.remove(attachment.id);
    await attachmentStore.deletePrivate([...attachmentFileKeys(attachment), attachment.uploadKey]);
  }, 'discarding an attachment');

/** Delete a picture and every file it has, as {@link discard} does an attachment. */
const discardPicture = (picture: BoardPictureRecord): Promise<void> =>
  boardAttachmentCleanup(async () => {
    await BoardPictureRepository.remove(picture.id);
    await attachmentStore.deletePrivate([...pictureFileKeys(picture), picture.uploadKey]);
  }, 'discarding a picture');

/**
 * Delete everything a removed message was posted with. Never throws: it
 * follows a removal that is already written.
 */
export const discardMedia = async ({ attachment, pictures }: PostedMedia): Promise<void> => {
  await Promise.all([
    ...(attachment === null ? [] : [discard(attachment)]),
    ...pictures.map(discardPicture),
  ]);
};
