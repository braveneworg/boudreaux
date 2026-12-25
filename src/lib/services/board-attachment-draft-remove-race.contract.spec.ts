/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import type { BoardFailure } from '@/test-utils/board-record-fixtures';
import { boardDraftScene } from '@/test-utils/contract-db/board-draft-scene';
import { findRowIds, findRows } from '@/test-utils/contract-db/contract-database';
import {
  withRequestBeforeDelete,
  withRequestBeforeUpdate,
} from '@/test-utils/contract-db/placed-request';

import { BoardAttachmentService } from './board-attachment-service';
import { BoardMessageService } from './board-message-service';
import { boardReencodeJob } from './board-reencode-job';
import { BoardViewerService } from './board-viewer-service';

// Contract: a draft removed while it re-encodes, and posted once that
// re-encode succeeds, is posted or discarded on a real MongoDB, never both,
// with the file store stood in for. The removal read the draft while it was
// in flight; the post needs it ready, so the re-encode settles in between.
// The two requests are not left to race: each case puts the post inside the
// removal at the one point where a lock has to hold, so a missing lock
// fails every run. Every case stores its own rows. Runs only under
// `pnpm run test:db`.
//
// Proved on 2026-12-24, on a scratch database, one lock at a time. With
// "still a draft" taken out of `BoardAttachmentRepository.markDraftDiscarded`
// and the id left, "stays with a message that claimed it" failed: the
// removal answered that it removed a message's attachment, and marked it.
// With "not marked discarded" taken out of the message repository's claim,
// "is not claimed" failed: the message was stored, carrying a row the
// member had been told was removed. Both pass with the locks in. With the
// removal's own delete of a row it finds settled taken out, "is deleted by
// the removal itself" failed: the row stayed, marked, with nothing left to
// delete it.

vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    deletePrivate: vi.fn(async () => undefined),
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
const { seedInFlightDraft, seedTopic, removeScene } = boardDraftScene(prefix, AT);

const store = vi.mocked(attachmentStore);

const NOT_FOUND = { code: 'NOT_FOUND', message: 'Attachment not found.' };

/**
 * A member exempt from approval who holds a draft whose re-encode is in
 * flight, and the requests that meet over it. What they post is public at
 * once, so its files are published before its message is written.
 */
const seedMeeting = async () => {
  const { holder, attachmentId, uploadKey, reencoded } = await seedInFlightDraft({
    attachExemptAt: AT,
    attachExemptBy: 'f'.repeat(24),
  });
  const topicId = await seedTopic();
  const viewer: BoardViewer = await BoardViewerService.resolve({
    id: holder.userId,
    username: holder.username,
    role: 'user',
  });
  store.deletePrivate.mockClear();

  return {
    files: [reencoded.copyKey, uploadKey],
    /** The re-encode succeeds, as the callback route hands that over. */
    settle: () =>
      jobRunner.complete(
        boardReencodeJob,
        attachmentId,
        { ok: true, data: reencoded },
        { authorId: holder.userId }
      ),
    /** The member's post; what it was refused with, if it was. */
    post: (): Promise<BoardFailure> =>
      boardFailureOf(
        BoardMessageService.post(viewer, {
          topicId,
          parentId: null,
          bodyHtml: '<p>contract</p>',
          attachmentId,
        })
      ),
    /** The member's removal; what it was refused with, if it was. */
    remove: (): Promise<BoardFailure> =>
      boardFailureOf(BoardAttachmentService.removeDraft(viewer, attachmentId)),
    /** What is left: the member's messages, their attachments, and what was deleted. */
    left: async () => {
      const messageIds = await findRowIds('boardMessage', { authorId: holder.userId });
      const attachments = await findRows('boardAttachment', { authorId: holder.userId }, [
        'messageId',
        'discardedAt',
      ]);

      return { messageIds, attachments, deleted: store.deletePrivate.mock.calls };
    },
  };
};

afterAll(removeScene);

describe('a draft removed while it re-encodes, whose re-encode settles meanwhile (Docker Mongo contract)', () => {
  it('is the message’s attachment when the post came first: the removal finds nothing', async () => {
    const meeting = await seedMeeting();

    await meeting.settle();
    const posted = await meeting.post();
    const removed = await meeting.remove();

    const { messageIds, ...left } = await meeting.left();
    expect({ posted, removed, left }).toEqual({
      posted: {},
      removed: NOT_FOUND,
      left: { attachments: [{ messageId: messageIds[0], discardedAt: null }], deleted: [] },
    });
    expect(messageIds).toHaveLength(1);
  });

  it('is discarded when the removal came first: the post stores nothing', async () => {
    const meeting = await seedMeeting();

    const removed = await meeting.remove();
    await meeting.settle();
    const posted = await meeting.post();

    expect({ posted, removed, left: await meeting.left() }).toEqual({
      posted: {
        code: 'NOT_FOUND',
        message: 'That attachment is no longer waiting. Attach the file again.',
      },
      removed: {},
      left: { messageIds: [], attachments: [], deleted: [[meeting.files]] },
    });
  });

  // The removal has read the draft, in flight; the re-encode then succeeds
  // and its settle step finds a draft to keep; only then is the mark sent.
  // No settle step is left to come.
  it('is deleted by the removal itself, with the copy just written, when it settled before the mark', async () => {
    const meeting = await seedMeeting();

    const removed = await withRequestBeforeUpdate(
      'boardAttachment',
      meeting.settle,
      meeting.remove
    );

    expect({ removed, left: await meeting.left() }).toEqual({
      removed: {},
      left: { messageIds: [], attachments: [], deleted: [[meeting.files]] },
    });
  });

  // The removal has read the draft, in flight; the re-encode then succeeds
  // and the post stores its message and claims the draft; only then is the
  // removal's mark sent.
  it('stays with a message that claimed it between the removal’s read and its mark', async () => {
    const meeting = await seedMeeting();
    let posted: BoardFailure | undefined;

    const removed = await withRequestBeforeUpdate(
      'boardAttachment',
      async () => {
        await meeting.settle();
        posted = await meeting.post();
      },
      meeting.remove
    );

    const { messageIds, ...left } = await meeting.left();
    expect({ posted, removed, left }).toEqual({
      posted: {},
      removed: NOT_FOUND,
      left: { attachments: [{ messageId: messageIds[0], discardedAt: null }], deleted: [] },
    });
    expect(messageIds).toHaveLength(1);
  });

  // The removal has read the draft, in flight; the re-encode then succeeds
  // and the post reads the draft, ready, and is publishing its files. The
  // removal's mark is sent, and it finds the row settled; only then is the
  // post's message written, and only after that is the removal's delete sent.
  it('is not claimed by a post that read it ready before the mark and writes after it', async () => {
    const meeting = await seedMeeting();
    const publishing = Promise.withResolvers<void>();
    const marked = Promise.withResolvers<void>();
    store.publish.mockImplementationOnce(async () => {
      publishing.resolve();
      await marked.promise;
    });
    let posting: Promise<BoardFailure> | undefined;
    let posted: BoardFailure | undefined;
    let removed: BoardFailure | undefined;

    try {
      removed = await withRequestBeforeUpdate(
        'boardAttachment',
        async () => {
          await meeting.settle();
          posting = meeting.post();
          await publishing.promise;
        },
        () =>
          withRequestBeforeDelete(
            'boardAttachment',
            async () => {
              marked.resolve();
              posted = await posting;
            },
            meeting.remove
          )
      );
    } finally {
      // A removal that sends no mark never starts the post, and one that
      // sends no delete never lets it go on. Neither the stand-in nor the
      // post is left waiting for the case that runs next.
      store.publish.mockReset();
      marked.resolve();
      await posting;
    }

    expect({
      posted,
      removed,
      left: await meeting.left(),
      takenBack: store.unpublish.mock.calls.length,
    }).toEqual({
      posted: { code: 'NOT_FOUND', message: 'That attachment is no longer waiting.' },
      removed: {},
      left: { messageIds: [], attachments: [], deleted: [[meeting.files]] },
      takenBack: 1,
    });
  });
});
