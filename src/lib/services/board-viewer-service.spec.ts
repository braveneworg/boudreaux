/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardMemberRecord } from '@/test-utils/board-record-fixtures';

import {
  assertCanTakePart,
  assertModerator,
  BoardForbiddenError,
  BoardRuleError,
} from './board-rules';
import { BoardViewerService } from './board-viewer-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { countHeld: vi.fn() },
}));
vi.mock('@/lib/repositories/sms-blast-repository', () => ({
  SmsBlastRepository: { countSince: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const READ_AT = new Date('2026-12-10T00:00:00.000Z');
const user = { id: USER_ID, username: 'ann', role: 'user' };

const viewer = (over: Partial<BoardViewer> = {}): BoardViewer => ({
  id: USER_ID,
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
  ...over,
});

describe('BoardViewerService.resolve', () => {
  it('reads a user with no member row as a plain member', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardViewerService.resolve(user)).resolves.toEqual(viewer());
    expect(vi.mocked(BoardMemberRepository.findByUserId).mock.calls).toEqual([[USER_ID]]);
  });

  it('makes a member with the moderator role a moderator', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR' })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toEqual(
      viewer({ isModerator: true, attaches: 'freely' })
    );
  });

  it('makes an admin a moderator by their site role', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardViewerService.resolve({ ...user, role: 'admin' })).resolves.toEqual(
      viewer({ isAdmin: true, isModerator: true, attaches: 'freely' })
    );
  });

  it('does not make a manager a moderator', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardViewerService.resolve({ ...user, role: 'manager' })).resolves.toEqual(
      viewer()
    );
  });

  it('marks a removed member, who then moderates nothing', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR', removedAt: READ_AT })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toEqual(
      viewer({ isRemoved: true, isModerator: false })
    );
  });

  it('lets a moderator attach freely', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR' })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toMatchObject({ attaches: 'freely' });
  });

  it('lets an admin attach freely', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardViewerService.resolve({ ...user, role: 'admin' })).resolves.toMatchObject({
      attaches: 'freely',
    });
  });

  it('holds for a moderator what a member a moderator let attach attaches', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ attachAllowedAt: READ_AT })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toMatchObject({ attaches: 'held' });
  });

  it('lets a member an admin exempted from approval attach freely', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ attachAllowedAt: READ_AT, attachExemptAt: READ_AT })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toMatchObject({ attaches: 'freely' });
  });

  it('lets a member with an exemption and no leave to attach attach nothing', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ attachExemptAt: READ_AT })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toMatchObject({ attaches: 'never' });
  });

  it('lets a removed member attach nothing, whatever they were let before', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ attachAllowedAt: READ_AT, attachExemptAt: READ_AT, removedAt: READ_AT })
    );

    await expect(BoardViewerService.resolve(user)).resolves.toMatchObject({ attaches: 'never' });
  });

  it('reads a user who has not chosen a username as nameless', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);

    await expect(BoardViewerService.resolve({ id: USER_ID, role: null })).resolves.toEqual(
      viewer({ username: null })
    );
  });
});

describe('BoardViewerService.state', () => {
  it('tells a guest nothing, and counts nothing for them', async () => {
    await expect(BoardViewerService.state(null)).resolves.toEqual({
      viewer: null,
      unreadAnnouncements: 0,
      heldMessages: 0,
    });
    expect(SmsBlastRepository.countSince).not.toHaveBeenCalled();
    expect(BoardModerationRepository.countHeld).not.toHaveBeenCalled();
  });

  it('counts the announcements sent since a member last opened them', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ announcementsReadAt: READ_AT })
    );
    vi.mocked(SmsBlastRepository.countSince).mockResolvedValueOnce(2);

    await expect(BoardViewerService.state(user)).resolves.toEqual({
      viewer: viewer(),
      unreadAnnouncements: 2,
      heldMessages: 0,
    });
    expect(vi.mocked(SmsBlastRepository.countSince).mock.calls).toEqual([[READ_AT]]);
    expect(BoardModerationRepository.countHeld).not.toHaveBeenCalled();
  });

  it('counts every announcement for a member who never opened them', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);
    vi.mocked(SmsBlastRepository.countSince).mockResolvedValueOnce(5);

    await BoardViewerService.state(user);

    expect(vi.mocked(SmsBlastRepository.countSince).mock.calls).toEqual([[null]]);
  });

  it('counts no more unread announcements than the announcements view lists', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);
    vi.mocked(SmsBlastRepository.countSince).mockResolvedValueOnce(112);

    const state = await BoardViewerService.state(user);

    expect(state.unreadAnnouncements).toBe(30);
  });

  it('tells a moderator how many messages await approval', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ role: 'MODERATOR' })
    );
    vi.mocked(SmsBlastRepository.countSince).mockResolvedValueOnce(0);
    vi.mocked(BoardModerationRepository.countHeld).mockResolvedValueOnce(3);

    await expect(BoardViewerService.state(user)).resolves.toMatchObject({ heldMessages: 3 });
  });
});

describe('assertCanTakePart', () => {
  it('lets a member with a username take part', () => {
    expect(() => assertCanTakePart(viewer())).not.toThrow();
  });

  it('refuses a removed member in words they can read', () => {
    expect(() => assertCanTakePart(viewer({ isRemoved: true }))).toThrow(
      new BoardRuleError(
        'INVALID_INPUT',
        'You were removed from the message board. You can still read it.'
      )
    );
  });

  it('asks a nameless member to choose a username first', () => {
    expect(() => assertCanTakePart(viewer({ username: null }))).toThrow(
      new BoardRuleError('INVALID_INPUT', 'Choose a username on your profile before you post.')
    );
  });

  it('tells a removed member so before asking them for a username', () => {
    expect(() => assertCanTakePart(viewer({ isRemoved: true, username: null }))).toThrow(
      new BoardRuleError(
        'INVALID_INPUT',
        'You were removed from the message board. You can still read it.'
      )
    );
  });
});

describe('assertModerator', () => {
  it('lets a moderator through', () => {
    expect(() => assertModerator(viewer({ isModerator: true }))).not.toThrow();
  });

  it('refuses anyone else', () => {
    expect(() => assertModerator(viewer())).toThrow(BoardForbiddenError);
  });
});
