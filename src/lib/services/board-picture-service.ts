/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentUploadPrefix, bareContentType } from '@fakefour/job-contract';

import { boardPictureRefusal } from '@/lib/board/board-picture-rules';
import { attachmentStateOf } from '@/lib/community/attachment-state';
import {
  BOARD_PICTURES_FULL_MESSAGE,
  BOARD_PICTURES_PER_MESSAGE,
  BOARD_PICTURES_WAITING_MAX,
} from '@/lib/constants/board-pictures';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { AttachmentUploadTarget } from '@/lib/types/domain/board-attachment';
import type {
  BoardPictureRecord,
  BoardPictureRef,
  BoardPictureUploadState,
} from '@/lib/types/domain/board-picture';
import { isDataErrorWithCode } from '@/lib/types/domain/errors';
import type { RequestBoardUploadInput } from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { boardPictureReencodeJob } from './board-picture-reencode-job';
import { boardPictureSongs } from './board-picture-songs';
import { assertCanTakePart, BoardRuleError } from './board-rules';
import {
  acceptsUploadAgreement,
  assertUploadsSetUp,
  issueUploadAddress,
} from './board-upload-address';

const WRONG_KEY_MESSAGE = 'That upload is not yours.';
const NOT_UPLOADED_MESSAGE = 'That picture did not arrive. Try the file again.';
const ALREADY_POSTED_MESSAGE = 'That picture was posted already. Add it again.';
const GONE_MESSAGE = 'A picture in this message is no longer waiting. Add it again.';
const PROCESSING_MESSAGE = 'Wait until every picture has finished processing.';
const SONG_GONE_MESSAGE = 'A song in this message can’t be played any more. Choose another.';

/** What confirming a picture's upload did. */
interface BoardPictureConfirm {
  pictureId: string;
  /** Whether this confirm started the re-encode. Only then is it the caller's to run. */
  reencodeStarted: boolean;
}

const refuse = (message: string, code: 'INVALID_INPUT' | 'NOT_FOUND' = 'INVALID_INPUT'): never => {
  throw new BoardRuleError(code, message);
};

/** Refuse an upload of this type and size when it is no picture the board takes. */
const assertPicture = (contentType: string, bytes: number): void => {
  const refusal = boardPictureRefusal(contentType, bytes);
  if (refusal !== null) {
    refuse(refusal);
  }
};

const isInFlight = (picture: BoardPictureRecord): boolean =>
  attachmentStateOf(picture).state === 'processing';

/** Every private file a picture has: what its re-encode wrote, and its upload. */
const privateKeysOf = ({ copyKey, cardKey, uploadKey }: BoardPictureRecord): string[] =>
  [copyKey, cardKey, uploadKey].filter((key): key is string => key !== null);

/**
 * Delete the oldest pictures a member never posted, past the number that is
 * kept. One whose re-encode is in flight is left, since its files are still
 * being written; one a message claimed meanwhile stays with it. Never throws.
 */
const clearOldest = (authorId: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const waiting = await BoardPictureRepository.findWaitingOf(authorId);
    const surplus = waiting.slice(BOARD_PICTURES_WAITING_MAX).filter((old) => !isInFlight(old));
    for (const old of surplus) {
      if (await BoardPictureRepository.removeWaiting(old.id)) {
        await attachmentStore.deletePrivate(privateKeysOf(old));
      }
    }
  }, 'clearing a member’s oldest unposted pictures');

/**
 * The pictures a member uploads for a message's body (ADR-0039), until a
 * message claims them. Any member who may take part can add one; whether the
 * message is then held is the message service's to say. An upload goes
 * straight to the private bucket and is re-encoded before it can be posted,
 * by the pipeline an attachment uses. Messages here are written for the
 * member and shown as is.
 */
export class BoardPictureService {
  /**
   * Answer somewhere to upload one picture. A member who has not accepted the
   * upload agreement accepts it with the request.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async requestUpload(
    viewer: BoardViewer,
    input: RequestBoardUploadInput,
    now: Date = new Date()
  ): Promise<AttachmentUploadTarget> {
    assertCanTakePart(viewer);
    assertUploadsSetUp();
    assertPicture(input.contentType, input.fileSize);
    const accepts = await acceptsUploadAgreement(viewer.id, input.acceptAgreement);

    return issueUploadAddress(viewer.id, input, accepts, now);
  }

  /**
   * Turn a finished upload into a picture waiting to be posted, and start its
   * re-encode. What the store holds decides the type and the size, not what
   * the browser declared. Confirming one upload twice answers the same
   * picture and starts its re-encode once.
   *
   * @throws BoardRuleError naming the broken rule.
   */
  static async confirmUpload(viewer: BoardViewer, uploadKey: string): Promise<BoardPictureConfirm> {
    assertCanTakePart(viewer);
    assertUploadsSetUp();

    if (!uploadKey.startsWith(attachmentUploadPrefix(viewer.id))) {
      refuse(WRONG_KEY_MESSAGE);
    }

    const upload = await attachmentStore.headUpload(uploadKey);
    if (!upload) {
      return refuse(NOT_UPLOADED_MESSAGE);
    }

    assertPicture(upload.contentType, upload.bytes);

    let pictureId: string;
    try {
      ({ id: pictureId } = await BoardPictureRepository.create({
        authorId: viewer.id,
        uploadKey,
        uploadBytes: upload.bytes,
        uploadType: bareContentType(upload.contentType),
      }));
    } catch (error) {
      if (!isDataErrorWithCode(error, 'DUPLICATE')) {
        throw error;
      }

      const made = await BoardPictureRepository.findByUploadKey(uploadKey);

      return made?.messageId === null
        ? { pictureId: made.id, reencodeStarted: false }
        : refuse(ALREADY_POSTED_MESSAGE);
    }

    await clearOldest(viewer.id);
    const triggered = await jobRunner.trigger(boardPictureReencodeJob, pictureId);

    return { pictureId, reencodeStarted: triggered.success && triggered.data.started };
  }

  /** Run a picture's re-encode through the job runner. Never throws: it runs in `after()`. */
  static async runReencode(pictureId: string): Promise<void> {
    await jobRunner.run(boardPictureReencodeJob, pictureId, undefined);
  }

  /** Where a member's own unposted picture stands, or `null` when they have no such picture. */
  static async uploadState(
    { id: viewerId }: BoardViewer,
    pictureId: string
  ): Promise<BoardPictureUploadState | null> {
    const picture = await BoardPictureRepository.findById(pictureId);
    if (picture === null || picture.authorId !== viewerId || picture.messageId !== null) {
      return null;
    }

    return { id: picture.id, ...attachmentStateOf(picture) };
  }

  /**
   * The pictures a message's body names, once each may be posted: the
   * member's own, waiting, re-encoded, and with a song anyone may play. The
   * write that stores the message claims them; this is the read before it.
   *
   * @returns The pictures with what the message says each shows and plays.
   * @throws BoardRuleError naming the broken rule.
   */
  static async postable(
    { id: viewerId }: BoardViewer,
    refs: BoardPictureRef[]
  ): Promise<BoardPictureRecord[]> {
    if (refs.length === 0) {
      return [];
    }

    if (refs.length > BOARD_PICTURES_PER_MESSAGE) {
      refuse(BOARD_PICTURES_FULL_MESSAGE);
    }

    const [waiting, songs] = await Promise.all([
      BoardPictureRepository.findWaitingOf(viewerId),
      boardPictureSongs(refs.flatMap(({ songFileId }) => songFileId ?? [])),
    ]);

    return refs.map(({ pictureId, alt, songFileId }) => {
      const picture = waiting.find(({ id }) => id === pictureId);
      if (picture === undefined) {
        return refuse(GONE_MESSAGE, 'NOT_FOUND');
      }

      const { state } = attachmentStateOf(picture);
      if (state !== 'ready') {
        refuse(state === 'processing' ? PROCESSING_MESSAGE : GONE_MESSAGE);
      }

      if (songFileId !== null && !songs.has(songFileId)) {
        refuse(SONG_GONE_MESSAGE);
      }

      return { ...picture, alt, songFileId };
    });
  }
}
