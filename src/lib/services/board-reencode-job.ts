/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import type {
  BoardAttachmentRecord,
  ReencodedBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';

import { settleBoardDraft } from './board-attachment-draft';
import { boardReencodeAdapter } from './board-reencode-adapter';

import type { BoardReencodeTypes } from './board-reencode-adapter';

/** The types of an attachment's re-encode (see the job runner). */
export type BoardReencodeJobTypes = BoardReencodeTypes<BoardAttachmentRecord>;

/**
 * The re-encode of a message's video or audio attachment (ADR-0034).
 *
 * It is the draft module's adapter at the job runner's seam: where an
 * outcome is written, the module decides what becomes of the draft
 * (`settleBoardDraft`), so neither one whose holder can no longer attach
 * nor one its member removed meanwhile outlives its re-encode. An
 * attachment is video or audio, so a file that turned out to be a picture
 * fails.
 */
export const boardReencodeJob = boardReencodeAdapter<
  BoardAttachmentRecord,
  ReencodedBoardAttachmentData
>({
  kind: 'board-reencode',
  noun: 'Attachment',
  path: (attachmentId) => `/api/board/attachments/${attachmentId}`,
  repository: BoardAttachmentRepository,
  kindOf: ({ kind }) => kind,
  writtenOf: ({ kind, ...written }) => (kind === 'IMAGE' ? null : { kind, ...written }),
  settle: settleBoardDraft,
});
