/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { AdminUserService } from '@/lib/services/admin-user-service';
import { loggers } from '@/lib/utils/logger';

import { makeUserAdminAction } from './make-user-admin-action';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate', () => ({ gateAction: vi.fn() }));
vi.mock('@/lib/services/admin-user-service', () => ({
  AdminUserService: { makeAdmin: vi.fn() },
}));
vi.mock('@/lib/utils/logger', () => ({ loggers: { auth: { error: vi.fn() } } }));

const USER_ID = 'a'.repeat(24);
const ADMIN_ID = 'b'.repeat(24);

const gate = vi.mocked(gateAction);
const makeAdmin = vi.mocked(AdminUserService.makeAdmin);

/** Have the gate let an admin across. Safe: the action reads the user's id alone. */
const asAdmin = (): void => {
  gate.mockResolvedValue({ success: true, session: { user: { id: ADMIN_ID } } } as Awaited<
    ReturnType<typeof gateAction>
  >);
};

beforeEach(() => {
  gate.mockReset();
  makeAdmin.mockReset();
  asAdmin();
});

describe('makeUserAdminAction', () => {
  it('crosses the gate as an admin', async () => {
    makeAdmin.mockResolvedValueOnce('made');

    await makeUserAdminAction({ userId: USER_ID });

    expect(gate.mock.calls).toEqual([['admin']]);
  });

  it.each([
    ['UNAUTHENTICATED', 'Unauthorized'],
    ['FORBIDDEN', 'Unauthorized'],
    ['BANNED', 'Account suspended'],
  ] as const)('answers a %s refusal of the gate, and changes nobody', async (code, error) => {
    gate.mockResolvedValue({ success: false, error, code });

    expect(await makeUserAdminAction({ userId: USER_ID })).toEqual({ success: false, error });
    expect(makeAdmin.mock.calls).toEqual([]);
  });

  it.each([
    ['nothing', undefined],
    ['an id that is no ObjectId', { userId: 'alice' }],
    ['a filter in place of an id', { userId: { $ne: null } }],
  ])('refuses %s, and changes nobody', async (_, input) => {
    expect(await makeUserAdminAction(input)).toEqual({
      success: false,
      error: 'That user cannot be made an admin.',
    });
    expect(makeAdmin.mock.calls).toEqual([]);
  });

  it.each(['made', 'already-admin'] as const)(
    'answers well when the user is an admin at the end: %s',
    async (outcome) => {
      makeAdmin.mockResolvedValueOnce(outcome);

      expect(await makeUserAdminAction({ userId: USER_ID })).toEqual({ success: true });
      expect(makeAdmin.mock.calls).toEqual([[USER_ID, ADMIN_ID]]);
    }
  );

  it.each([
    ['not-found', 'That user no longer exists.'],
    ['banned', 'A banned user cannot be made an admin.'],
  ] as const)('says why for the outcome %s', async (outcome, error) => {
    makeAdmin.mockResolvedValueOnce(outcome);

    expect(await makeUserAdminAction({ userId: USER_ID })).toEqual({ success: false, error });
  });

  it('answers a failure without its cause, and logs it', async () => {
    const down = new Error('mongo is down');
    makeAdmin.mockRejectedValueOnce(down);

    expect(await makeUserAdminAction({ userId: USER_ID })).toEqual({
      success: false,
      error: 'We could not make that user an admin. Please try again.',
    });
    expect(vi.mocked(loggers.auth.error).mock.calls).toEqual([
      ['A user could not be made an admin', down, { userId: USER_ID, byUserId: ADMIN_ID }],
    ]);
  });
});
