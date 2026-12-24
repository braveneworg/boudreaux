/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_FIXTURE_NOW,
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
  boardMessageRecord,
} from '@/test-utils/board-record-fixtures';

import {
  boardAttachmentOf,
  discardBoardAttachment,
  withBoardAttachmentPublished,
  withdrawBoardAttachmentsOf,
} from './board-attachment-moderation';
import { boardAttachmentViewsFor } from './board-attachment-views';
import { BoardModerationService } from './board-moderation-service';

import type * as AttachmentViews from './board-attachment-views';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { findHeld: vi.fn(), decide: vi.fn(), removeMember: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return { canSeeBoardMessage, BoardMessageRepository: {} };
});
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`) },
}));
vi.mock('./board-attachment-moderation', () => ({
  boardAttachmentOf: vi.fn(async () => null),
  withBoardAttachmentPublished: vi.fn(async (_attachment: unknown, approve: () => unknown) =>
    approve()
  ),
  discardBoardAttachment: vi.fn(async () => undefined),
  withdrawBoardAttachmentsOf: vi.fn(async () => undefined),
}));
vi.mock('./board-attachment-views', async (importActual) => ({
  ...(await importActual<typeof AttachmentViews>()),
  boardAttachmentViewsFor: vi.fn(async () => new Map()),
}));
// The draft module is the real one, over a stubbed repository and file store.
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null), removeDraft: vi.fn() },
}));

const NOW = BOARD_FIXTURE_NOW;
const COPY_KEY = `copies/u2/${'c'.repeat(24)}/copy.mp3`;
const CDN_URL = `https://cdn.example/media/${COPY_KEY}`;

const { findDraftOf, removeDraft } = vi.mocked(BoardAttachmentRepository);
const moderator: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' };
const held = boardMessageRecord('m1', { status: 'HELD' });
const approved = boardMessageRecord('m1');
const removed = boardMessageRecord('m1', { status: 'REMOVED' });
const attachment = boardAttachmentRecord({
  messageId: 'm1',
  copyKey: COPY_KEY,
  reencodeStatus: 'succeeded',
});

const decide = vi.mocked(BoardModerationRepository.decide);

describe('BoardModerationService.held, with attachments', () => {
  it('shows each held message with what was posted with it', async () => {
    const view = {
      id: 'a1',
      kind: 'AUDIO' as const,
      url: '/x',
      posterUrl: null,
      durationSeconds: 5,
    };
    vi.mocked(BoardModerationRepository.findHeld).mockResolvedValueOnce([
      { ...held, topic: { title: 'Flexi discs' } },
    ]);
    vi.mocked(boardAttachmentViewsFor).mockResolvedValueOnce(new Map([['m1', view]]));

    const [row] = await BoardModerationService.held(moderator);

    expect(row?.attachment).toBe(view);
  });
});

describe('BoardModerationService.decide, on a message with an attachment', () => {
  it('writes an approval with the attachment’s files published around it', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(approved);

    await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect(vi.mocked(withBoardAttachmentPublished).mock.calls.map(([given]) => given)).toEqual([
      attachment,
    ]);
  });

  it('answers the approved message with its attachment on the CDN', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(approved);

    const view = await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect(view.attachment?.url).toBe(CDN_URL);
  });

  it('answers an approved message hidden with its author without a CDN address', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce({ ...approved, hiddenAt: NOW });

    const view = await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect(view.attachment?.url).toBe(`/api/board/attachments/${attachment.id}/file?part=copy`);
  });

  it('approves nothing whose files could not be published', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    vi.mocked(withBoardAttachmentPublished).mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW)).rejects.toThrow(
      'S3 is down'
    );
    expect(decide).not.toHaveBeenCalled();
  });

  it('deletes the attachment of a message it removed, and answers the message without it', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(removed);

    const view = await BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW);

    expect([view.attachment, vi.mocked(discardBoardAttachment).mock.calls]).toEqual([
      null,
      [[attachment]],
    ]);
  });

  it('publishes nothing for a removal', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(removed);

    await BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW);

    expect(withBoardAttachmentPublished).not.toHaveBeenCalled();
  });

  it('keeps the attachment of a message someone else decided before the removal', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(null);

    await expect(
      boardFailureOf(BoardModerationService.decide(moderator, 'm1', 'REMOVED', NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
    expect(discardBoardAttachment).not.toHaveBeenCalled();
  });

  it('keeps the attachment of a message it approved', async () => {
    vi.mocked(boardAttachmentOf).mockResolvedValueOnce(attachment);
    decide.mockResolvedValueOnce(approved);

    await BoardModerationService.decide(moderator, 'm1', 'APPROVED', NOW);

    expect(discardBoardAttachment).not.toHaveBeenCalled();
  });

  it.each(['APPROVED', 'REMOVED'] as const)(
    'answers a message with no attachment that is %s without one, and deletes nothing',
    async (status) => {
      decide.mockResolvedValueOnce({ ...held, status });

      const view = await BoardModerationService.decide(moderator, 'm1', status, NOW);

      expect([view.attachment, vi.mocked(discardBoardAttachment).mock.calls]).toEqual([null, []]);
    }
  );
});

describe('BoardModerationService.kick, of a member with attachments', () => {
  it('takes their files off the CDN once they are removed', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: 'u2', role: 'user' } as never);
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await BoardModerationService.kick(moderator, 'u2', NOW);

    expect(vi.mocked(withdrawBoardAttachmentsOf).mock.calls).toEqual([['u2']]);
    expect(
      vi.mocked(BoardModerationRepository.removeMember).mock.invocationCallOrder[0]
    ).toBeLessThan(vi.mocked(withdrawBoardAttachmentsOf).mock.invocationCallOrder[0] ?? 0);
  });

  it('discards the draft they can no longer post, once they are removed', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: 'u2', role: 'user' } as never);
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);
    findDraftOf.mockResolvedValueOnce(boardAttachmentRecord({ id: 'd1', authorId: 'u2' }));

    await BoardModerationService.kick(moderator, 'u2', NOW);

    expect([findDraftOf.mock.calls, removeDraft.mock.calls]).toEqual([[['u2']], [['d1']]]);
    expect(
      vi.mocked(BoardModerationRepository.removeMember).mock.invocationCallOrder[0]
    ).toBeLessThan(findDraftOf.mock.invocationCallOrder[0] ?? 0);
  });

  it('touches no file, and no draft, of a member it refused to remove', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: 'u2', role: 'admin' } as never);
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await BoardModerationService.kick(moderator, 'u2', NOW).catch(() => undefined);

    expect(withdrawBoardAttachmentsOf).not.toHaveBeenCalled();
    expect(findDraftOf).not.toHaveBeenCalled();
  });
});
