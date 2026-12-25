/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { loggers } from '@/lib/utils/logger';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

// A confirm that is refused while the member holds another upload's draft
// deletes the upload it names, unless an attachment was made from it. One
// was when the member removed that upload's draft while it re-encodes: the
// re-encode is still reading the upload, and it is deleted with its row at
// settle (ADR-0034).

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    createDraft: vi.fn(async () => ({ status: 'taken' })),
    findDraftOf: vi.fn(),
    hasAttachmentMadeFrom: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: {} }));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: { trigger: vi.fn() } }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    headUpload: vi.fn(async () => ({ contentType: 'audio/mpeg', bytes: 2048 })),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const NOW = new Date('2026-12-24T12:00:00.000Z');
const UPLOAD_KEY = `uploads/${USER_ID}/11111111-2222-3333`;

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const TAKEN = {
  code: 'INVALID_INPUT',
  message: 'You already have an attachment waiting. Post it or remove it first.',
};

const repository = vi.mocked(BoardAttachmentRepository);
const deletePrivate = vi.mocked(attachmentStore.deletePrivate);
const logError = vi.mocked(loggers.board.error);

/** Confirm an upload while the member holds the draft made from another. */
const confirmBesideAnotherDraft = () => {
  repository.findDraftOf.mockResolvedValueOnce(
    boardAttachmentRecord({ uploadKey: `uploads/${USER_ID}/another-upload` })
  );

  return boardFailureOf(
    BoardAttachmentService.confirmUpload(
      MEMBER,
      { uploadKey: UPLOAD_KEY, fileName: 'take.mp3' },
      NOW
    )
  );
};

describe('BoardAttachmentService.confirmUpload, refused for the draft the member holds', () => {
  it.each([
    ['keeps the upload an attachment was made from', true, []],
    ['deletes the upload no attachment was made from', false, [[[UPLOAD_KEY]]]],
  ])('%s', async (_outcome, made, deleted) => {
    repository.hasAttachmentMadeFrom.mockResolvedValueOnce(made);

    const refused = await confirmBesideAnotherDraft();

    expect({
      refused,
      asked: repository.hasAttachmentMadeFrom.mock.calls,
      deleted: deletePrivate.mock.calls,
    }).toEqual({ refused: TAKEN, asked: [[UPLOAD_KEY]], deleted });
  });

  it('keeps the upload, and still refuses, when it cannot tell whether one was made from it', async () => {
    repository.hasAttachmentMadeFrom.mockRejectedValueOnce(new Error('database down'));

    const refused = await confirmBesideAnotherDraft();

    expect({ refused, deleted: deletePrivate.mock.calls, logged: logError.mock.calls }).toEqual({
      refused: TAKEN,
      deleted: [],
      logged: [
        ['[board attachments] deleting a refused upload failed', { error: 'database down' }],
      ],
    });
  });
});
