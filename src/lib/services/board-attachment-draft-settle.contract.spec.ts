/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { attachmentCopyPrefix } from '@fakefour/job-contract';

import { jobRunner } from '@/lib/services/job-runner/job-runner';
import type { JobResult } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import {
  boardDraftScene,
  DRAFT_SCENE_MODERATOR,
  draftSceneKeysOf,
} from '@/test-utils/contract-db/board-draft-scene';
import type { DraftHolder } from '@/test-utils/contract-db/board-draft-scene';
import { findRowIds } from '@/test-utils/contract-db/contract-database';
import { withRequestBeforeDelete } from '@/test-utils/contract-db/placed-request';

import { BoardAttachingService } from './board-attaching-service';
import { BoardMessageService } from './board-message-service';
import { boardReencodeJob } from './board-reencode-job';
import { BoardViewerService } from './board-viewer-service';

import type { BoardReencodeJobTypes } from './board-reencode-job';

// Contract: a draft whose holder can no longer attach while its re-encode
// is in flight is left until the re-encode settles, and discarded then, on a
// real MongoDB, with the file store stood in for. The outcome arrives as
// the callback route hands it to the job runner, once the claim is won.
// Every case stores its own rows. Runs only under `pnpm run test:db`.
//
// Proved on 2026-12-24 by taking the "no message carries it" clause out of
// `BoardAttachmentRepository.removeDraft` and leaving the id: "stays with
// the message that claimed it" then failed, the message left with no
// attachment, and passed with the clause in.

vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { deletePrivate: vi.fn(async () => undefined) },
}));

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
const { seedHolder, seedAttachment, seedTopic, attachmentsOf, removeScene } = boardDraftScene(
  prefix,
  AT
);

const deletePrivate = vi.mocked(attachmentStore.deletePrivate);

type Outcome = JobResult<BoardReencodeJobTypes['data']>;

const FAILED: Outcome = { ok: false, error: 'too-long' };

/** A member who holds a draft whose re-encode is in flight. */
const seedInFlight = async () => {
  const holder = await seedHolder();
  const [, uploadKey = ''] = draftSceneKeysOf(holder.userId);
  const attachmentId = await seedAttachment(holder.userId, {
    copyKey: null,
    reencodeStatus: 'processing',
    reencodeStartedAt: new Date(),
  });
  const copyKey = `${attachmentCopyPrefix(holder.userId, attachmentId)}copy.mp3`;
  const succeeded: Outcome = {
    ok: true,
    data: {
      kind: 'AUDIO',
      copyKey,
      cardKey: null,
      posterKey: null,
      copyBytes: 1024,
      width: null,
      height: null,
      durationSeconds: 5,
    },
  };
  deletePrivate.mockClear();

  return {
    holder,
    attachmentId,
    succeeded,
    keys: { copyKey, uploadKey },
    /** The re-encode's outcome, as the callback route hands it over. */
    settle: (outcome: Outcome) =>
      jobRunner.complete(boardReencodeJob, attachmentId, outcome, { authorId: holder.userId }),
  };
};

const takeLeaveBack = ({ username }: DraftHolder): Promise<void> =>
  BoardAttachingService.disallow(DRAFT_SCENE_MODERATOR, username);

afterAll(removeScene);

describe('a draft still being processed when its holder can no longer attach (Docker Mongo contract)', () => {
  it('is left while its files are still being written', async () => {
    const { holder, attachmentId } = await seedInFlight();

    await takeLeaveBack(holder);

    expect({ left: await attachmentsOf(holder), deleted: deletePrivate.mock.calls }).toEqual({
      left: [{ id: attachmentId, messageId: null, reencodeStatus: 'processing' }],
      deleted: [],
    });
  });

  it('is discarded with its upload when its re-encode fails', async () => {
    const { holder, settle, keys } = await seedInFlight();
    await takeLeaveBack(holder);

    await settle(FAILED);

    expect({ left: await attachmentsOf(holder), deleted: deletePrivate.mock.calls }).toEqual({
      left: [],
      deleted: [[[keys.uploadKey]]],
    });
  });

  it('is discarded with the copy just written when its re-encode succeeds', async () => {
    const { holder, settle, succeeded, keys } = await seedInFlight();
    await takeLeaveBack(holder);

    await settle(succeeded);

    expect({ left: await attachmentsOf(holder), deleted: deletePrivate.mock.calls }).toEqual({
      left: [],
      deleted: [[[keys.copyKey, keys.uploadKey]]],
    });
  });

  it.each([
    ['ready', 'succeeded'],
    ['failed', 'failed'],
  ] as const)('stays, %s, when its holder can still attach', async (_state, reencodeStatus) => {
    const { holder, attachmentId, settle, succeeded } = await seedInFlight();

    await settle(reencodeStatus === 'succeeded' ? succeeded : FAILED);

    expect({ left: await attachmentsOf(holder), deleted: deletePrivate.mock.calls }).toEqual({
      left: [{ id: attachmentId, messageId: null, reencodeStatus }],
      deleted: [],
    });
  });

  // The settle has read the draft, ready now; the member's post, sent with a
  // viewer read before their leave was taken back, then stores its message
  // and claims the draft; only then is the settle's delete sent.
  it('stays with the message that claimed it between the settle’s read and its delete', async () => {
    const { holder, attachmentId, settle, succeeded } = await seedInFlight();
    const topicId = await seedTopic();
    const viewer = await BoardViewerService.resolve({
      id: holder.userId,
      username: holder.username,
      role: 'user',
    });
    await takeLeaveBack(holder);
    let refusal: object | undefined;

    await withRequestBeforeDelete(
      'boardAttachment',
      async () => {
        const post = { topicId, parentId: null, bodyHtml: '<p>contract</p>', attachmentId };
        refusal = await boardFailureOf(BoardMessageService.post(viewer, post));
      },
      () => settle(succeeded)
    );

    const [messageId = null] = await findRowIds('boardMessage', { authorId: holder.userId });
    expect({
      refusal,
      left: await attachmentsOf(holder),
      deleted: deletePrivate.mock.calls,
    }).toEqual({
      refusal: {},
      left: [{ id: attachmentId, messageId, reencodeStatus: 'succeeded' }],
      deleted: [],
    });
    expect(messageId).not.toBeNull();
  });
});
