/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { attachmentUploadPrefix } from '@fakefour/job-contract';

import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import { boardDraftScene } from '@/test-utils/contract-db/board-draft-scene';
import { findRows } from '@/test-utils/contract-db/contract-database';

import { BoardAttachmentService } from './board-attachment-service';
import { boardReencodeJob } from './board-reencode-job';
import { BoardViewerService } from './board-viewer-service';

import type * as AttachmentReencode from './attachment-reencode';

// Contract: a confirm of an upload whose draft was removed while it
// re-encodes, on a real MongoDB, through the module's interface, with the
// file store stood in for. A confirm can be sent twice, and the second can
// arrive after the removal. It is refused, and the upload it names is not
// deleted: a re-encode is still reading it, and it is deleted with its row
// at settle. Every case stores its own rows. Runs only under
// `pnpm run test:db`.
//
// One upload makes one attachment: the unique index on the upload key
// refuses a second row, here as in production (`unique-indexes.ts`).
//
// Proved on 2026-12-24, on a scratch database. With a refused upload
// deleted whatever was made from it, both "deletes nothing under the
// re-encode" cases failed: the upload was deleted while its row waited
// for settle. With none ever deleted, "still deletes" failed.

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
const { seedInFlightDraft, removeScene } = boardDraftScene(prefix, AT);

const deletePrivate = vi.mocked(attachmentStore.deletePrivate);

const TAKEN = {
  code: 'INVALID_INPUT',
  message: 'You already have an attachment waiting. Post it or remove it first.',
};

/** A member who removed their draft while its re-encode was in flight. */
const seedRemovedInFlight = async () => {
  const { holder, attachmentId, uploadKey, reencoded } = await seedInFlightDraft();
  const member: BoardViewer = await BoardViewerService.resolve({
    id: holder.userId,
    username: holder.username,
    role: 'user',
  });
  await BoardAttachmentService.removeDraft(member, attachmentId);

  return {
    member,
    attachmentId,
    uploadKey,
    files: [reencoded.copyKey, uploadKey],
    /** The confirm of an upload; what it made, or the code it was refused with. */
    confirm: (key: string): Promise<unknown> =>
      BoardAttachmentService.confirmUpload(member, { uploadKey: key, fileName: 'take.mp3' }, AT),
    /** The ids of the member's stored attachments. */
    storedIds: async () =>
      (await findRows('boardAttachment', { authorId: holder.userId }, ['id'])).map(({ id }) => id),
    /** The removed draft's re-encode succeeds, as the callback route hands that over. */
    settle: () =>
      jobRunner.complete(
        boardReencodeJob,
        attachmentId,
        { ok: true, data: reencoded },
        { authorId: holder.userId }
      ),
  };
};

/** A confirm that must be refused: the code it was refused with, or what it made. */
const refusalOf = (confirm: Promise<unknown>): Promise<unknown> =>
  confirm.then(
    (made) => ({ made }),
    (error: unknown) => (error instanceof Error && 'code' in error ? error.code : error)
  );

afterAll(removeScene);

describe('a confirm of an upload whose draft was removed while it re-encodes (Docker Mongo contract)', () => {
  it('is refused, and deletes nothing under the re-encode: the upload goes with its row at settle', async () => {
    const { attachmentId, uploadKey, files, confirm, storedIds, settle } =
      await seedRemovedInFlight();

    const refused = await refusalOf(confirm(uploadKey));
    const whileInFlight = { stored: await storedIds(), deleted: [...deletePrivate.mock.calls] };
    await settle();

    expect({
      refused,
      whileInFlight,
      settled: { stored: await storedIds(), deleted: deletePrivate.mock.calls },
    }).toEqual({
      refused: 'DUPLICATE',
      whileInFlight: { stored: [attachmentId], deleted: [] },
      settled: { stored: [], deleted: [[files]] },
    });
  });

  it('is refused for the draft the member holds since, and deletes nothing under the re-encode', async () => {
    const { member, attachmentId, uploadKey, confirm, storedIds } = await seedRemovedInFlight();
    const next = await BoardAttachmentService.requestUpload(
      member,
      { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: true },
      AT
    );
    const { attachmentId: nextId } = await BoardAttachmentService.confirmUpload(
      member,
      { uploadKey: next.uploadKey, fileName: 'next.mp3' },
      AT
    );

    const refused = await boardFailureOf(confirm(uploadKey));

    expect({ refused, stored: await storedIds(), deleted: deletePrivate.mock.calls }).toEqual({
      refused: TAKEN,
      stored: [attachmentId, nextId],
      deleted: [],
    });
  });

  it('still deletes a refused upload that no attachment was made from', async () => {
    const { member, confirm } = await seedRemovedInFlight();
    const { uploadKey: heldKey } = await BoardAttachmentService.requestUpload(
      member,
      { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: true },
      AT
    );
    await confirm(heldKey);
    // No address is handed out while a draft is held: this one was got before.
    const other = { uploadKey: `${attachmentUploadPrefix(member.id)}${randomUUID()}` };

    const refused = await boardFailureOf(confirm(other.uploadKey));

    expect({ refused, deleted: deletePrivate.mock.calls }).toEqual({
      refused: TAKEN,
      deleted: [[[other.uploadKey]]],
    });
  });
});
