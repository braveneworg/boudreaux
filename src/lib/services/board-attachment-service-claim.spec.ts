/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: {} }));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({ attachmentStore: {} }));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const NOW = BOARD_FIXTURE_NOW;
const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);

const HELD_MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const MODERATOR: BoardViewer = { ...HELD_MEMBER, isModerator: true, attaches: 'freely' };

const draft = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  authorId: USER_ID,
  kind: 'VIDEO',
  copyKey: `copies/${USER_ID}/${ATTACHMENT_ID}/copy.mp4`,
  reencodeStatus: 'succeeded',
});

const findDraftOf = vi.mocked(BoardAttachmentRepository.findDraftOf);

// Whether a re-encode is still in flight is read off the clock.
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => vi.useRealTimers());

describe('BoardAttachmentService.postable', () => {
  it.each([
    ['a member whose attachments are held', HELD_MEMBER],
    ['a moderator', MODERATOR],
  ])('answers the re-encoded draft %s holds', async (_who, viewer) => {
    findDraftOf.mockResolvedValueOnce(draft);

    await expect(BoardAttachmentService.postable(viewer, ATTACHMENT_ID, null)).resolves.toEqual(
      draft
    );
    expect(findDraftOf.mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses an attachment on a reply', async () => {
    await expect(
      boardFailureOf(BoardAttachmentService.postable(MODERATOR, ATTACHMENT_ID, 'm1'))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'A reply can’t carry an attachment. Start a new message in the topic.',
    });
    expect(findDraftOf).not.toHaveBeenCalled();
  });

  it('refuses a member whose leave to attach was taken back since they uploaded', async () => {
    await expect(
      boardFailureOf(
        BoardAttachmentService.postable({ ...HELD_MEMBER, attaches: 'never' }, ATTACHMENT_ID, null)
      )
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'A moderator has to let you attach video and audio first.',
    });
    expect(findDraftOf).not.toHaveBeenCalled();
  });

  // Another member's draft, and an attachment a message carries, are not
  // what the member holds: the repository's one definition of a draft leaves
  // them out, which `board-attachment-draft.contract.spec.ts` proves.
  it.each([
    ['when the member holds no draft', null],
    ['that is not the draft the member holds', { ...draft, id: 'e'.repeat(24) }],
  ])('refuses an attachment %s', async (_what, held) => {
    findDraftOf.mockResolvedValueOnce(held);

    await expect(
      boardFailureOf(BoardAttachmentService.postable(MODERATOR, ATTACHMENT_ID, null))
    ).resolves.toEqual({
      code: 'NOT_FOUND',
      message: 'That attachment is no longer waiting. Attach the file again.',
    });
  });

  it.each([
    [
      'still processing',
      { reencodeStatus: 'processing', reencodeStartedAt: NOW, copyKey: null },
      'Wait until the attachment has finished processing.',
    ],
    [
      'that failed',
      { reencodeStatus: 'failed', reencodeError: 'unreadable', copyKey: null },
      'The attachment could not be processed. Remove it, then post.',
    ],
  ])('refuses a draft %s', async (_what, over, message) => {
    findDraftOf.mockResolvedValueOnce({ ...draft, ...over });

    await expect(
      boardFailureOf(BoardAttachmentService.postable(MODERATOR, ATTACHMENT_ID, null))
    ).resolves.toEqual({ code: 'INVALID_INPUT', message });
  });
});
