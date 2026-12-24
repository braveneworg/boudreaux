/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import { boardDraftScene, DRAFT_SCENE_MODERATOR } from '@/test-utils/contract-db/board-draft-scene';
import { findRowIds } from '@/test-utils/contract-db/contract-database';
import type { SeedRow } from '@/test-utils/contract-db/documents';
import { withRequestBeforeDelete } from '@/test-utils/contract-db/placed-request';

import { BoardAttachingService } from './board-attaching-service';
import { BoardMemberService } from './board-member-service';
import { BoardMessageService } from './board-message-service';
import { BoardViewerService } from './board-viewer-service';

// Contract: a draft is posted or discarded on a real MongoDB, never both,
// with the file store stood in for. The member's post is sent as its action
// sends it: the viewer is read first, so the post has only that earlier
// viewer to go by, and the moderator's write is the other request. The two
// requests are not left to race: each case puts one inside the other at the
// one point where a lock has to hold, so a missing lock fails every run.
// Every case stores its own rows. Runs only under `pnpm run test:db`.
//
// Proved on 2026-12-24, one lock at a time. With the "no message carries
// it" clause taken out of `BoardAttachmentRepository.removeDraft`, "keeps a
// draft a message claimed between" failed on three runs out of three: the
// message was left with no attachment, its files deleted. With the count
// check taken out of the message repository's claim, "stores no message"
// failed. Both pass with the locks in. A timed race was tried first and
// dropped: see
// docs/lessons/testing/a-race-narrower-than-a-millisecond-is-placed-not-timed.md.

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
const { seedHolder, seedAttachment, seedTopic, attachmentsOf, removeScene } = boardDraftScene(
  prefix,
  AT
);

const store = vi.mocked(attachmentStore);

/** A member who holds a re-encoded draft, and the two requests that meet over it. */
const seedMeeting = async (memberRow: Partial<SeedRow<'boardMember'>> = {}) => {
  const holder = await seedHolder(memberRow);
  const attachmentId = await seedAttachment(holder.userId);
  const topicId = await seedTopic();
  store.deletePrivate.mockClear();

  return {
    /** The viewer as `runBoardAction` reads it from the session's user. */
    viewer: (): Promise<BoardViewer> =>
      BoardViewerService.resolve({ id: holder.userId, username: holder.username, role: 'user' }),
    /** The member's post; what it was refused with, if it was. */
    post: (viewer: BoardViewer) =>
      boardFailureOf(
        BoardMessageService.post(viewer, {
          topicId,
          parentId: null,
          bodyHtml: '<p>contract</p>',
          attachmentId,
        })
      ),
    /** The moderator's write: the member's leave to attach is taken back. */
    disallow: () => BoardAttachingService.disallow(DRAFT_SCENE_MODERATOR, holder.username),
    /** What is left: the member's messages, what carries their attachments, and file deletes. */
    left: async () => {
      const messageIds = await findRowIds('boardMessage', { authorId: holder.userId });
      const carriedBy = (await attachmentsOf(holder)).map(({ messageId }) => messageId);

      return { messageIds, carriedBy, filesDeleted: store.deletePrivate.mock.calls.length };
    },
  };
};

const POSTED = { filesDeleted: 0 };
const DISCARDED = { messageIds: [], carriedBy: [], filesDeleted: 1 };

afterAll(removeScene);

describe('a draft whose holder’s leave to attach is taken back (Docker Mongo contract)', () => {
  it('is discarded with its files, and a post that names it after is refused', async () => {
    const meeting = await seedMeeting();
    const viewer = await meeting.viewer();

    await meeting.disallow();
    const refusal = await meeting.post(viewer);

    expect({ refusal, left: await meeting.left() }).toEqual({
      refusal: {
        code: 'NOT_FOUND',
        message: 'That attachment is no longer waiting. Attach the file again.',
      },
      left: DISCARDED,
    });
  });

  it('keeps a draft a message claimed first, with its files', async () => {
    const meeting = await seedMeeting();
    const viewer = await meeting.viewer();

    const refusal = await meeting.post(viewer);
    await meeting.disallow();

    const { messageIds, ...left } = await meeting.left();
    expect({ refusal, left }).toEqual({
      refusal: {},
      left: { ...POSTED, carriedBy: messageIds },
    });
    expect(messageIds).toHaveLength(1);
  });

  // The discard has read the draft; the post then stores its message and
  // claims the draft; only then is the discard's delete sent.
  it('keeps a draft a message claimed between the discard’s read and its delete', async () => {
    const meeting = await seedMeeting();
    const viewer = await meeting.viewer();
    let refusal: object | undefined;

    await withRequestBeforeDelete(
      'boardAttachment',
      async () => {
        refusal = await meeting.post(viewer);
      },
      meeting.disallow
    );

    const { messageIds, ...left } = await meeting.left();
    expect({ refusal, left }).toEqual({
      refusal: {},
      left: { ...POSTED, carriedBy: messageIds },
    });
    expect(messageIds).toHaveLength(1);
  });

  // The post has read the draft and is publishing its files; the leave is
  // taken back and the draft discarded; only then is the message written.
  it('stores no message for a draft discarded between the post’s read and its write', async () => {
    const meeting = await seedMeeting({ attachExemptAt: AT, attachExemptBy: 'f'.repeat(24) });
    const viewer = await meeting.viewer();
    store.publish.mockImplementationOnce(meeting.disallow);

    const refusal = await meeting.post(viewer);

    expect({
      attached: viewer.attaches,
      refusal,
      left: await meeting.left(),
      takenBack: store.unpublish.mock.calls.length,
    }).toEqual({
      attached: 'freely',
      refusal: { code: 'NOT_FOUND', message: 'That attachment is no longer waiting.' },
      left: DISCARDED,
      takenBack: 1,
    });
  });
});

describe('a draft whose holder is returned from moderator to a plain member (Docker Mongo contract)', () => {
  const NO_LEAVE = { attachAllowedAt: null, attachAllowedBy: null };

  it.each([
    ['is discarded when no moderator had let them attach', NO_LEAVE, []],
    ['stays theirs when a moderator had let them attach', {}, [null]],
  ])('%s', async (_outcome, leave, carriedBy) => {
    const holder = await seedHolder({ role: 'MODERATOR', ...leave });
    await seedAttachment(holder.userId);

    await BoardMemberService.removeModerator(holder.username);

    expect((await attachmentsOf(holder)).map(({ messageId }) => messageId)).toEqual(carriedBy);
  });
});
