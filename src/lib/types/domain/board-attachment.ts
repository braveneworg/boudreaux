/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardAttachmentKind } from '@/lib/constants/board-attachments';
import type { Json } from '@/lib/types/domain/shared';

import type { ReencodeProgressStage } from '@fakefour/job-contract';

/**
 * Domain types for the video and audio attached to board messages
 * (ADR-0034). The record is the repository's read model, held to the stored
 * row by a drift guard in `board-attachment-repository.ts`.
 */

/** The scalar fields of a stored attachment. Every key is a private-bucket key. */
export interface BoardAttachmentRecord {
  id: string;
  authorId: string;
  /** The message it was posted with; `null` while it is its author's draft. */
  messageId: string | null;
  kind: BoardAttachmentKind;
  fileName: string;
  uploadKey: string;
  uploadBytes: number;
  uploadType: string;
  copyKey: string | null;
  cardKey: string | null;
  posterKey: string | null;
  copyBytes: number | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  reencodeStatus: string | null;
  reencodeError: string | null;
  reencodeStartedAt: Date | null;
  reencodeJobToken: string | null;
  reencodeProgress: Json | null;
  /**
   * When its member removed it while it was re-encoding. From then on it is
   * no draft; the row and its files are deleted once the re-encode settles.
   */
  discardedAt: Date | null;
  createdAt: Date;
}

/** What the repository needs to create a draft. */
export interface CreateBoardAttachmentData {
  authorId: string;
  kind: BoardAttachmentKind;
  fileName: string;
  uploadKey: string;
  uploadBytes: number;
  uploadType: string;
}

/** What creating a draft did. */
export type BoardDraftCreate =
  | { status: 'created'; attachment: BoardAttachmentRecord }
  /** The author already holds a draft: a member holds one at a time. */
  | { status: 'taken' };

/** What confirming an upload did. */
export interface BoardUploadConfirm {
  /** The draft made from the upload, by this confirm or by an earlier one of it. */
  attachmentId: string;
  /** Whether this confirm started the draft's re-encode. Only then is it the caller's to run. */
  reencodeStarted: boolean;
}

/** What a successful re-encode wrote, as the attachment stores it. */
export interface ReencodedBoardAttachmentData {
  kind: BoardAttachmentKind;
  copyKey: string;
  cardKey: string | null;
  posterKey: string | null;
  copyBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

/** An attachment as a message shows it: always one whose re-encoded copy exists. */
export interface BoardAttachmentView {
  id: string;
  kind: BoardAttachmentKind;
  /**
   * Where the copy plays from: the CDN for a public message, and otherwise
   * a board address that answers its author and moderators only.
   */
  url: string;
  /** A video's frame; `null` for audio. */
  posterUrl: string | null;
  durationSeconds: number | null;
}

/** A member's draft as the composer shows it. */
export interface BoardDraftAttachment {
  id: string;
  kind: BoardAttachmentKind;
  fileName: string;
  state: AttachmentState;
  /** Why it failed, written for its author; `null` unless it failed. */
  error: string | null;
  /** The latest checkpoint while it is processing. */
  progress: AttachmentProgress | null;
}

/** What the composer is told about attaching: the member's draft, and whether they agreed. */
export interface BoardDraftState {
  draft: BoardDraftAttachment | null;
  /** Whether the member accepted the current upload agreement. */
  agreed: boolean;
}

/** Where to upload one file, and the key to confirm it with. */
export interface AttachmentUploadTarget {
  uploadUrl: string;
  uploadKey: string;
}

/** Where an attachment stands, as a screen shows it. */
export type AttachmentState = 'processing' | 'ready' | 'failed';

/** A stored re-encode checkpoint, as the status view surfaces it. */
export interface AttachmentProgress {
  stage: ReencodeProgressStage;
  percent?: number;
  at: string;
}
