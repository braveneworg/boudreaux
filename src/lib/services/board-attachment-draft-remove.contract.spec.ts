/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { jobRunner } from '@/lib/services/job-runner/job-runner';
import type { JobResult } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { loggers } from '@/lib/utils/logger';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import { boardDraftScene, DRAFT_SCENE_MODERATOR } from '@/test-utils/contract-db/board-draft-scene';
import type { DraftHolder } from '@/test-utils/contract-db/board-draft-scene';
import { findRowIds, findRows } from '@/test-utils/contract-db/contract-database';
import { withRequestBeforeDelete } from '@/test-utils/contract-db/placed-request';

import { BoardAttachmentService } from './board-attachment-service';
import { BoardMessageService } from './board-message-service';
import { boardReencodeJob } from './board-reencode-job';
import { BoardStandingService } from './board-standing-service';
import { BoardViewerService } from './board-viewer-service';

import type * as AttachmentReencode from './attachment-reencode';
import type { BoardReencodeJobTypes } from './board-reencode-job';

// Contract: a member removes a draft that is still re-encoding, on a real
// MongoDB, through the module's interface, with the file store stood in
// for. The draft is no longer theirs from that call on; the row and every
// file it has are deleted when the re-encode settles, and not before. The
// outcome arrives as the callback route hands it to the job runner, once
// the claim is won. Every case stores its own rows. Runs only under
// `pnpm run test:db`.
//
// Every case here failed on `origin/main` at 025b5e83, where the removal
// was refused with "This attachment is still processing."

vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    headUpload: vi.fn(async () => ({ bytes: 2048, contentType: 'audio/mpeg' })),
    presignUpload: vi.fn(async () => 'https://private.example/upload'),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('./attachment-reencode', async (importActual) => ({
  ...(await importActual<typeof AttachmentReencode>()),
  attachmentsAvailable: () => true,
}));
// The day's allowance is counted in a store of its own, not in MongoDB.
vi.mock('@/lib/utils/submission-allowances', () => ({ allowAttachmentUpload: async () => true }));

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
const { seedInFlightDraft, seedTopic, removeScene } = boardDraftScene(prefix, AT);

const deletePrivate = vi.mocked(attachmentStore.deletePrivate);
// A failure in what follows a write is logged, not thrown: the log is where it would show.
const logError = vi.spyOn(loggers.board, 'error');

type Outcome = JobResult<BoardReencodeJobTypes['data']>;

const FAILED: Outcome = { ok: false, error: 'too-long' };
const GONE = {
  code: 'NOT_FOUND',
  message: 'That attachment is no longer waiting. Attach the file again.',
};

/** A member who holds a draft whose re-encode is in flight, as they are read for a request. */
const seedInFlight = async () => {
  const { holder, attachmentId, uploadKey, reencoded } = await seedInFlightDraft();
  deletePrivate.mockClear();

  return {
    holder,
    attachmentId,
    /** Every file it has once its re-encode succeeded, or the one it has when that failed. */
    filesAfter: (outcome: 'succeeded' | 'failed'): string[] =>
      outcome === 'succeeded' ? [reencoded.copyKey, uploadKey] : [uploadKey],
    viewer: (): Promise<BoardViewer> =>
      BoardViewerService.resolve({ id: holder.userId, username: holder.username, role: 'user' }),
    /** The re-encode's outcome, as the callback route hands it over. */
    settle: (outcome: 'succeeded' | 'failed') =>
      jobRunner.complete(
        boardReencodeJob,
        attachmentId,
        outcome === 'succeeded' ? { ok: true, data: reencoded } : FAILED,
        { authorId: holder.userId }
      ),
  };
};

/** What is stored of a holder's attachments, by id: marked or not, and how far its re-encode is. */
const storedOf = async ({ userId }: DraftHolder) => {
  const rows = await findRows('boardAttachment', { authorId: userId }, [
    'id',
    'messageId',
    'reencodeStatus',
    'discardedAt',
  ]);

  return Object.fromEntries(
    rows.map(({ id, discardedAt, ...row }) => [id, { ...row, marked: discardedAt !== null }])
  );
};

afterAll(async () => {
  logError.mockRestore();
  await removeScene();
});

describe('a draft removed while it is still re-encoding (Docker Mongo contract)', () => {
  it('lets its member attach another file at once, and is deleted with every file at settle', async () => {
    const { holder, attachmentId, filesAfter, viewer, settle } = await seedInFlight();
    const member = await viewer();

    await BoardAttachmentService.removeDraft(member, attachmentId);
    const shown = await BoardAttachmentService.draft(member);
    const { uploadKey } = await BoardAttachmentService.requestUpload(
      member,
      { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: true },
      AT
    );
    const next = await BoardAttachmentService.confirmUpload(
      member,
      { uploadKey, fileName: 'next.mp3' },
      AT
    );
    const whileInFlight = {
      stored: await storedOf(holder),
      deleted: [...deletePrivate.mock.calls],
    };
    await settle('succeeded');

    const kept = { messageId: null, reencodeStatus: 'pending', marked: false };
    expect({
      shown,
      started: next.reencodeStarted,
      whileInFlight,
      settled: { stored: await storedOf(holder), deleted: deletePrivate.mock.calls },
      shownAfter: (await BoardAttachmentService.draft(member)).draft?.id,
    }).toEqual({
      shown: { draft: null, agreed: false },
      started: true,
      whileInFlight: {
        stored: {
          [attachmentId]: { messageId: null, reencodeStatus: 'processing', marked: true },
          [next.attachmentId]: kept,
        },
        deleted: [],
      },
      settled: { stored: { [next.attachmentId]: kept }, deleted: [[filesAfter('succeeded')]] },
      shownAfter: next.attachmentId,
    });
  });

  // The outcome is recorded and the settle step is about to delete the row:
  // the one moment a removed draft is stored re-encoded. It is read then.
  it.each(['succeeded', 'failed'] as const)(
    'never reads as its member’s draft once its re-encode %s, and is gone after',
    async (outcome) => {
      const { holder, attachmentId, filesAfter, viewer, settle } = await seedInFlight();
      const member = await viewer();
      const topicId = await seedTopic();
      await BoardAttachmentService.removeDraft(member, attachmentId);
      let recorded: object | undefined;

      await withRequestBeforeDelete(
        'boardAttachment',
        async () => {
          const post = { topicId, parentId: null, bodyHtml: '<p>contract</p>', attachmentId };
          recorded = {
            stored: await storedOf(holder),
            shown: (await BoardAttachmentService.draft(member)).draft,
            post: await boardFailureOf(BoardMessageService.post(member, post)),
          };
        },
        () => settle(outcome)
      );

      expect({
        recorded,
        stored: await storedOf(holder),
        deleted: deletePrivate.mock.calls,
        messageIds: await findRowIds('boardMessage', { authorId: holder.userId }),
      }).toEqual({
        recorded: {
          stored: { [attachmentId]: { messageId: null, reencodeStatus: outcome, marked: true } },
          shown: null,
          post: GONE,
        },
        stored: {},
        deleted: [[filesAfter(outcome)]],
        messageIds: [],
      });
    }
  );

  it('is not found by a second removal, which changes nothing', async () => {
    const { holder, attachmentId, viewer } = await seedInFlight();
    const member = await viewer();
    const marks = () => findRows('boardAttachment', { authorId: holder.userId }, ['discardedAt']);

    await BoardAttachmentService.removeDraft(member, attachmentId);
    const first = await marks();
    const second = await boardFailureOf(BoardAttachmentService.removeDraft(member, attachmentId));

    expect({ second, marks: await marks(), deleted: deletePrivate.mock.calls }).toEqual({
      second: { code: 'NOT_FOUND', message: 'Attachment not found.' },
      marks: first,
      deleted: [],
    });
    expect(first).toEqual([{ discardedAt: expect.any(Date) }]);
  });

  // Both reasons to discard it at settle hold. A marked row is no draft, so
  // only the mark is acted on: the row and its files are deleted once.
  it.each([
    ['removed it, then lost their leave to attach', true],
    ['lost their leave to attach, then removed it', false],
  ])('is deleted once at settle, and nothing fails, when its member %s', async (_order, first) => {
    const { holder, attachmentId, filesAfter, viewer, settle } = await seedInFlight();
    const remove = async () => BoardAttachmentService.removeDraft(await viewer(), attachmentId);
    const takeLeaveBack = () =>
      BoardStandingService.disallowAttaching(DRAFT_SCENE_MODERATOR, holder.username);

    await (first ? remove() : takeLeaveBack());
    await (first ? takeLeaveBack() : remove());
    const whileInFlight = {
      stored: await storedOf(holder),
      deleted: [...deletePrivate.mock.calls],
    };
    await settle('succeeded');

    expect({
      whileInFlight,
      stored: await storedOf(holder),
      deleted: deletePrivate.mock.calls,
      logged: logError.mock.calls,
    }).toEqual({
      whileInFlight: {
        stored: { [attachmentId]: { messageId: null, reencodeStatus: 'processing', marked: true } },
        deleted: [],
      },
      stored: {},
      deleted: [[filesAfter('succeeded')]],
      logged: [],
    });
  });
});
