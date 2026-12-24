/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { attachmentUploadPrefix } from '@fakefour/job-contract';

import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import { boardDraftScene, draftSceneKeysOf } from '@/test-utils/contract-db/board-draft-scene';
import type { DraftHolder } from '@/test-utils/contract-db/board-draft-scene';
import { insertRow } from '@/test-utils/contract-db/contract-database';

import { BoardAttachmentService } from './board-attachment-service';
import { BoardViewerService } from './board-viewer-service';

import type * as AttachmentReencode from './attachment-reencode';

// Contract: the draft module's rules that only a real MongoDB can prove,
// through the module's interface, with the file store stood in for. A
// confirm sent twice makes one draft, and what a member holds is theirs and
// not yet posted, by the repository's one definition of a draft. Every case
// stores its own rows. Runs only under `pnpm run test:db`.

vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    headUpload: vi.fn(async () => ({ bytes: 2048, contentType: 'audio/mpeg' })),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('./attachment-reencode', async (importActual) => ({
  ...(await importActual<typeof AttachmentReencode>()),
  attachmentsAvailable: () => true,
}));

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
const { seedHolder, seedAttachment, seedTopic, attachmentsOf, removeScene } = boardDraftScene(
  prefix,
  AT
);

const GONE = {
  code: 'NOT_FOUND',
  message: 'That attachment is no longer waiting. Attach the file again.',
};
const NOT_FOUND = { code: 'NOT_FOUND', message: 'Attachment not found.' };

const deletePrivate = vi.mocked(attachmentStore.deletePrivate);

/** The viewer as `runBoardAction` reads it from the session's user. */
const viewerOf = ({ userId, username }: DraftHolder): Promise<BoardViewer> =>
  BoardViewerService.resolve({ id: userId, username, role: 'user' });

beforeEach(() => {
  deletePrivate.mockClear();
});

afterAll(removeScene);

describe('confirming an upload (Docker Mongo contract)', () => {
  it.each([
    ['one after the other', false],
    ['at once', true],
  ])('makes one draft of an upload confirmed twice, %s', async (_how, atOnce) => {
    const holder = await seedHolder();
    const viewer = await viewerOf(holder);
    const input = {
      uploadKey: `${attachmentUploadPrefix(holder.userId)}${randomUUID()}`,
      fileName: 'take.mp3',
    };
    const confirm = () => BoardAttachmentService.confirmUpload(viewer, input, AT);

    const confirms = atOnce
      ? await Promise.all([confirm(), confirm()])
      : [await confirm(), await confirm()];

    const drafts = await attachmentsOf(holder);
    const [{ id } = { id: 'no draft' }] = drafts;
    expect({
      confirms: confirms.toSorted((a, b) => Number(b.reencodeStarted) - Number(a.reencodeStarted)),
      drafts,
      deleted: deletePrivate.mock.calls,
    }).toEqual({
      confirms: [
        { attachmentId: id, reencodeStarted: true },
        { attachmentId: id, reencodeStarted: false },
      ],
      drafts: [{ id, messageId: null, reencodeStatus: 'pending' }],
      deleted: [],
    });
  });
});

describe('what a member holds (Docker Mongo contract)', () => {
  it('is not another member’s draft: it is neither removed nor posted for them', async () => {
    const [ann, bob] = [await seedHolder(), await seedHolder()];
    const draftId = await seedAttachment(ann.userId);
    const viewer = await viewerOf(bob);

    const refusals = [
      await boardFailureOf(BoardAttachmentService.removeDraft(viewer, draftId)),
      await boardFailureOf(BoardAttachmentService.postable(viewer, draftId, null)),
    ];

    expect({ refusals, left: await attachmentsOf(ann) }).toEqual({
      refusals: [NOT_FOUND, GONE],
      left: [{ id: draftId, messageId: null, reencodeStatus: 'succeeded' }],
    });
  });

  it('is not an attachment a message carries: it is neither removed nor posted again', async () => {
    const ann = await seedHolder();
    const messageId = await insertRow('boardMessage', {
      topicId: await seedTopic(),
      authorId: ann.userId,
      bodyHtml: '<p>contract</p>',
      bodyText: `${prefix}text`,
    });
    const postedId = await seedAttachment(ann.userId, { messageId });
    const viewer = await viewerOf(ann);

    const refusals = [
      await boardFailureOf(BoardAttachmentService.removeDraft(viewer, postedId)),
      await boardFailureOf(BoardAttachmentService.postable(viewer, postedId, null)),
    ];

    expect({ refusals, left: await attachmentsOf(ann), deleted: deletePrivate.mock.calls }).toEqual(
      {
        refusals: [NOT_FOUND, GONE],
        left: [{ id: postedId, messageId, reencodeStatus: 'succeeded' }],
        deleted: [],
      }
    );
  });

  it('is removed with every file it has, and the member holds none after', async () => {
    const ann = await seedHolder();
    const draftId = await seedAttachment(ann.userId);
    const viewer = await viewerOf(ann);

    await BoardAttachmentService.removeDraft(viewer, draftId);

    expect({
      left: await attachmentsOf(ann),
      deleted: deletePrivate.mock.calls,
      shown: await BoardAttachmentService.draft(viewer),
    }).toEqual({
      left: [],
      deleted: [[draftSceneKeysOf(ann.userId)]],
      shown: { draft: null, agreed: false },
    });
  });
});
