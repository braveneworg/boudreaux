/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardMemberRecord } from '@/test-utils/board-record-fixtures';
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText, inTexts, isPresent } from './_internal/filter-kit';
import { BoardMemberRepository } from './board-member-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const MODERATOR_ID = 'b'.repeat(24);
const AT = new Date('2026-12-17T09:00:00.000Z');
const UPSERT = { upsert: true };
const AUTHOR_FIELDS = { _id: 1, username: 1, email: 1 };

const MEMBER = boardMemberRecord({ userId: USER_ID, role: 'MODERATOR', attachAllowedAt: AT });
const STORED = { ...MEMBER, _id: MEMBER.id };
const ORPHAN = { ...STORED, _id: 'f'.repeat(24), userId: 'e'.repeat(24) };

const members = fakeModel();
const users = fakeModel();

describe('BoardMemberRepository', () => {
  beforeEach(() => {
    useFakeModels({ boardMember: members, user: users });
    members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  });

  describe('findByUserId', () => {
    it('reads the member row of a user, if they have one', async () => {
      members.findOne.mockReturnValueOnce(fakeQuery(null));

      await expect(BoardMemberRepository.findByUserId(USER_ID)).resolves.toBeNull();
      expect(members.findOne.mock.calls).toEqual([[{ userId: USER_ID }]]);
    });

    it('answers the row whole', async () => {
      members.findOne.mockReturnValueOnce(fakeQuery(STORED));

      await expect(BoardMemberRepository.findByUserId(USER_ID)).resolves.toEqual(MEMBER);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      members.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(BoardMemberRepository.findByUserId(USER_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('markAnnouncementsRead', () => {
    it('stamps when the member last opened the announcements, creating their row', async () => {
      await BoardMemberRepository.markAnnouncementsRead(USER_ID, AT);

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: { announcementsReadAt: AT } }, UPSERT],
      ]);
    });
  });

  describe('setRole', () => {
    it('stores the role, creating the member’s row', async () => {
      await BoardMemberRepository.setRole(USER_ID, 'MODERATOR');

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: { role: 'MODERATOR' } }, UPSERT],
      ]);
    });
  });

  describe('findModeratorsAndRemoved', () => {
    it('lists the moderators and the removed members with their usernames', async () => {
      const finding = fakeQuery([STORED, ORPHAN]);
      members.find.mockReturnValueOnce(finding);
      users.find.mockReturnValueOnce(fakeQuery([{ _id: USER_ID, username: 'ann' }]));

      await expect(BoardMemberRepository.findModeratorsAndRemoved()).resolves.toEqual([
        { ...MEMBER, user: { username: 'ann' } },
      ]);
      expect(members.find.mock.calls).toEqual([
        [{ $or: [{ role: 'MODERATOR' }, isPresent('removedAt')] }],
      ]);
      // No order is asked of the database: the list's own is settled after
      // the usernames are joined, and reads nothing a member's writes move.
      expect(finding.chain).toEqual([['lean']]);
      expect(users.find.mock.calls).toEqual([
        [{ _id: { $in: [USER_ID, ORPHAN.userId] } }, { _id: 1, username: 1 }],
      ]);
    });

    it('lists the removed first, then the moderators by name, however they were stored', async () => {
      const removed = boardMemberRecord({
        id: 'c'.repeat(24),
        userId: MODERATOR_ID,
        removedAt: AT,
      });
      const zed = boardMemberRecord({
        id: 'd'.repeat(24),
        userId: 'e'.repeat(24),
        role: 'MODERATOR',
      });
      members.find.mockReturnValueOnce(
        fakeQuery([zed, MEMBER, removed].map((member) => ({ ...member, _id: member.id })))
      );
      users.find.mockReturnValueOnce(
        fakeQuery([
          { _id: USER_ID, username: 'ann' },
          { _id: MODERATOR_ID, username: 'bob' },
          { _id: zed.userId, username: 'Zed' },
        ])
      );

      const listed = await BoardMemberRepository.findModeratorsAndRemoved();

      expect(listed.map(({ user }) => user.username)).toEqual(['bob', 'ann', 'Zed']);
    });
  });

  describe('findAllowedToAttach', () => {
    it('lists the members a moderator let attach, the most recently let first', async () => {
      const finding = fakeQuery([STORED]);
      members.find.mockReturnValueOnce(finding);
      users.find.mockReturnValueOnce(fakeQuery([{ _id: USER_ID, username: 'ann', role: 'user' }]));

      await expect(BoardMemberRepository.findAllowedToAttach()).resolves.toEqual([
        { ...MEMBER, user: { username: 'ann', role: 'user' } },
      ]);
      expect(members.find.mock.calls).toEqual([[isPresent('attachAllowedAt')]]);
      expect(finding.chain).toEqual([['sort', { attachAllowedAt: -1 }], ['lean']]);
      expect(users.find.mock.calls[0]?.[1]).toEqual({ _id: 1, username: 1, role: 1 });
    });
  });

  const leave = { attachAllowedAt: AT, attachAllowedBy: MODERATOR_ID };
  it.each([
    ['allowAttaching', BoardMemberRepository.allowAttaching, leave],
    [
      'allowAttachingExempt',
      BoardMemberRepository.allowAttachingExempt,
      { ...leave, attachExemptAt: AT, attachExemptBy: MODERATOR_ID },
    ],
  ] as const)(
    '%s stamps who and when in one write, creating the row',
    async (_name, write, stamped) => {
      await write(USER_ID, MODERATOR_ID, AT);

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: stamped }, UPSERT],
      ]);
    }
  );

  describe('disallowAttaching', () => {
    it('clears the allowance and any exemption, and tolerates a user with no row', async () => {
      members.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

      await expect(BoardMemberRepository.disallowAttaching(USER_ID)).resolves.toBeUndefined();

      expect(members.updateOne.mock.calls).toEqual([
        [
          { userId: USER_ID },
          {
            $set: {
              attachAllowedAt: null,
              attachAllowedBy: null,
              attachExemptAt: null,
              attachExemptBy: null,
            },
          },
        ],
      ]);
    });
  });

  describe('setAttachExempt', () => {
    it('stamps who exempted the member’s attachments from approval and when', async () => {
      await BoardMemberRepository.setAttachExempt(USER_ID, { by: MODERATOR_ID, at: AT });

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: { attachExemptAt: AT, attachExemptBy: MODERATOR_ID } }],
      ]);
    });

    it('clears the exemption when there is to be none', async () => {
      await BoardMemberRepository.setAttachExempt(USER_ID, null);

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: { attachExemptAt: null, attachExemptBy: null } }],
      ]);
    });
  });

  describe('findAuthorsByIds', () => {
    it('reads what a board row shows of each named user', async () => {
      const author = { username: 'ann', email: 'ann@example.com' };
      users.find.mockReturnValueOnce(fakeQuery([{ _id: USER_ID, ...author }]));

      await expect(BoardMemberRepository.findAuthorsByIds([USER_ID])).resolves.toEqual([
        { id: USER_ID, ...author },
      ]);
      expect(users.find.mock.calls).toEqual([[{ _id: { $in: [USER_ID] } }, AUTHOR_FIELDS]]);
    });

    it('asks nothing for no ids', async () => {
      await expect(BoardMemberRepository.findAuthorsByIds([])).resolves.toEqual([]);
      expect(users.find).not.toHaveBeenCalled();
    });
  });

  describe('findAuthorsByUsernames', () => {
    it('reads the users who hold the names, whatever the case', async () => {
      users.find.mockReturnValueOnce(fakeQuery([]));

      await BoardMemberRepository.findAuthorsByUsernames(['Ann', 'bob']);

      expect(users.find.mock.calls).toEqual([
        [{ username: inTexts(['Ann', 'bob']) }, AUTHOR_FIELDS],
      ]);
    });

    it('asks nothing for no names', async () => {
      await expect(BoardMemberRepository.findAuthorsByUsernames([])).resolves.toEqual([]);
      expect(users.find).not.toHaveBeenCalled();
    });
  });

  describe('findAuthorsByUsernameContaining', () => {
    it('reads the users whose username holds the text, read as text', async () => {
      users.find.mockReturnValueOnce(
        fakeQuery([{ _id: USER_ID, username: 'flexi(fan', email: 'fan@example.com' }])
      );

      await expect(BoardMemberRepository.findAuthorsByUsernameContaining('i(f')).resolves.toEqual([
        { id: USER_ID, username: 'flexi(fan', email: 'fan@example.com' },
      ]);
      expect(users.find.mock.calls).toEqual([[{ username: containsText('i(f') }, AUTHOR_FIELDS]]);
    });
  });
});
