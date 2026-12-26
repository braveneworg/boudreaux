/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { AttachmentState } from '@/lib/types/domain/board-attachment';
import type { Json } from '@/lib/types/domain/shared';

/**
 * Domain types for the pictures in board messages (ADR-0039). The record is
 * the repository's read model, held to the stored row by a drift guard in
 * `board-picture-repository.ts`.
 */

/** The scalar fields of a stored picture. Every key is a private-bucket key. */
export interface BoardPictureRecord {
  id: string;
  authorId: string;
  /** The message it was posted in; `null` while its author has not posted it. */
  messageId: string | null;
  /** What it shows, in its author's words; empty when they gave none. */
  alt: string;
  /** The track that plays under it, or `null`. The file may since be gone. */
  songFileId: string | null;
  uploadKey: string;
  uploadBytes: number;
  uploadType: string;
  copyKey: string | null;
  cardKey: string | null;
  copyBytes: number | null;
  width: number | null;
  height: number | null;
  reencodeStatus: string | null;
  reencodeError: string | null;
  reencodeStartedAt: Date | null;
  reencodeJobToken: string | null;
  reencodeProgress: Json | null;
  createdAt: Date;
}

/** What the repository needs to store a new picture. */
export interface CreateBoardPictureData {
  authorId: string;
  uploadKey: string;
  uploadBytes: number;
  uploadType: string;
}

/** What a successful re-encode wrote, as the picture stores it. */
export interface ReencodedBoardPictureData {
  copyKey: string;
  cardKey: string | null;
  copyBytes: number;
  width: number | null;
  height: number | null;
}

/** A picture as an editor's HTML names it: which, what it shows, and what plays under it. */
export interface BoardPictureRef {
  pictureId: string;
  alt: string;
  songFileId: string | null;
}

/** The song under a picture, as its reader plays it. */
export interface BoardPictureSongView {
  id: string;
  title: string;
  artistName: string | null;
  url: string;
}

/** A picture as a message shows it: always one whose re-encoded copy exists. */
export interface BoardPictureView {
  id: string;
  alt: string;
  /**
   * The full copy: on the CDN for a public message, and otherwise at a board
   * address that answers its author and moderators only.
   */
  url: string;
  /** A narrower copy, for where the picture is shown small. */
  cardUrl: string;
  width: number | null;
  height: number | null;
  song: BoardPictureSongView | null;
}

/** Where a picture a member has not posted stands, as the picture dialog shows it. */
export interface BoardPictureUploadState {
  id: string;
  state: AttachmentState;
  /** Why it failed, written for its author; `null` unless it failed. */
  error: string | null;
}
