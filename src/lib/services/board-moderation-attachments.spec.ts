/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardModerationService } from './board-moderation-service';

// A moderator's decision on a message that carries an attachment, through
// the real attachment files module: the repositories, the file store and
// the logger are stood in for. The order that module keeps, and what it
// does when a write or the file store fails, is in
// `board-attachment-files-approved.spec.ts` and
// `board-attachment-files-removed.spec.ts`. What removing a member does to
// their attachments is `BoardStandingService`'s, in
// `board-standing-service-removal.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { findHeld: vi.fn(), decide: vi.fn() },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findByMessageIds: vi.fn(async () => []),
    findById: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    deletePrivate: vi.fn(async () => undefined),
  },
}));

const NOW = BOARD_FIXTURE_NOW;
const COPY_KEY = `copies/u2/${'c'.repeat(24)}/copy.mp3`;
const CDN_URL = `https://cdn.example/media/${COPY_KEY}`;

const moderator: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' };
const held = boardMessageRecord('m1', { status: 'HELD' });
const approved = boardMessageRecord('m1');
const removed = boardMessageRecord('m1', { status: 'REMOVED' });
const attachment = boardAttachmentRecord({
  messageId: 'm1',
  copyKey: COPY_KEY,
  reencodeStatus: 'succeeded',
});
const BOARD_ADDRESS = `/api/board/attachments/${attachment.id}/file?part=copy`;

const decide = vi.mocked(BoardModerationRepository.decide);
const attachments = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

/** Stand in for the attachment the message was posted with. */
const carries = (): void => {
  attachments.findByMessageIds.mockResolvedValueOnce([attachment]);
};

describe('BoardModerationService.held, with attachments', () => {
  it('shows each held message with what was posted with it, played from the board address', async () => {
    vi.mocked(BoardModerationRepository.findHeld).mockResolvedValueOnce([
      { ...held, topic: { title: 'Flexi discs' } },
    ]);
    carries();

    const [row] = await BoardModerationService.held(moderator);

    expect(row?.attachment).toEqual({
      id: attachment.id,
      kind: 'AUDIO',
      url: BOARD_ADDRESS,
      posterUrl: null,
      durationSeconds: null,
    });
  });
});

describe('BoardModerationService.decide, on a message with an attachment', () => {
  it('writes an approval with the attachment’s files published for it', async () => {
    carries();
    decide.mockResolvedValueOnce(approved);

    await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect([
      attachments.findByMessageIds.mock.calls,
      store.publish.mock.calls,
      store.unpublish.mock.calls,
    ]).toEqual([[[['m1']]], [[[COPY_KEY]]], []]);
  });

  it('answers the approved message with its attachment on the CDN', async () => {
    carries();
    decide.mockResolvedValueOnce(approved);

    const view = await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect(view.attachment?.url).toBe(CDN_URL);
  });

  it('answers an approved message hidden with its author without a CDN address', async () => {
    const hidden = { ...approved, hiddenAt: NOW };
    carries();
    decide.mockResolvedValueOnce(hidden);
    // What the take-back reads afresh: the attachment, on its hidden message.
    attachments.findById.mockResolvedValueOnce(attachment);
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(hidden);

    const view = await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect([view.attachment?.url, store.unpublish.mock.calls]).toEqual([
      BOARD_ADDRESS,
      [[[COPY_KEY]]],
    ]);
  });

  it('approves nothing whose files could not be published', async () => {
    carries();
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW)).rejects.toThrow(
      'S3 is down'
    );
    expect(decide).not.toHaveBeenCalled();
  });

  it('deletes the attachment of a message it removed, and answers the message without it', async () => {
    carries();
    decide.mockResolvedValueOnce(removed);

    const view = await BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW);

    expect([
      view.attachment,
      attachments.remove.mock.calls,
      store.deletePrivate.mock.calls,
    ]).toEqual([null, [[attachment.id]], [[[COPY_KEY, attachment.uploadKey]]]]);
  });

  it('publishes nothing for a removal', async () => {
    carries();
    decide.mockResolvedValueOnce(removed);

    await BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW);

    expect(store.publish).not.toHaveBeenCalled();
  });

  it('keeps the attachment of a message someone else decided before the removal', async () => {
    carries();
    decide.mockResolvedValueOnce(null);

    await expect(
      boardFailureOf(BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
    expect([attachments.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });

  it('keeps the attachment of a message it approved', async () => {
    carries();
    decide.mockResolvedValueOnce(approved);

    await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect([attachments.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });

  it.each(['APPROVED', 'REMOVED'] as const)(
    'answers a message with no attachment that is %s without one, and moves no file',
    async (status) => {
      decide.mockResolvedValueOnce({ ...held, status });

      const view = await BoardModerationService.decide(moderator, 'm1', status, NOW);

      expect([
        view.attachment,
        attachments.remove.mock.calls,
        store.publish.mock.calls,
        store.deletePrivate.mock.calls,
      ]).toEqual([null, [], [], []]);
      // The decision itself is what differs between the two: it is written as asked.
      expect(decide.mock.calls).toEqual([
        ['m1', { status, decidedBy: moderator.id, decidedAt: NOW }],
      ]);
    }
  );
});
