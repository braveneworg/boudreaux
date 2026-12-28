/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use server';

import 'server-only';

import { gateAction } from '@/lib/auth/action-gate';
import { AdminUserService, type MakeAdminOutcome } from '@/lib/services/admin-user-service';
import { loggers } from '@/lib/utils/logger';
import { makeUserAdminInputSchema } from '@/lib/validation/admin-user-schema';

export type MakeUserAdminActionResult = { success: true } | { success: false; error: string };

const INVALID = 'That user cannot be made an admin.';
const FAILED = 'We could not make that user an admin. Please try again.';

const BANNED = 'A banned user cannot be made an admin.';
const GONE = 'That user no longer exists.';

/** What the admin is told for an outcome that leaves the user no admin. */
const refusalCopyFor = (outcome: Exclude<MakeAdminOutcome, 'made' | 'already-admin'>): string =>
  outcome === 'banned' ? BANNED : GONE;

/**
 * Make a user an admin. Admins only: the action crosses the action gate as
 * `'admin'` before it reads its input.
 *
 * @param input - `{ userId }`, the user to make an admin. Anything else in
 * it is dropped: the action grants the admin role and no other.
 * @returns `{ success: true }` when the user is an admin at the end, whether
 * this call made them one or they were one already. Otherwise
 * `{ success: false, error }`, where `error` is copy for the admin: the
 * gate's refusal, an input that names no user, a user who is banned or no
 * longer stored, or a failure of the write, which is logged and not shown.
 */
export const makeUserAdminAction = async (input: unknown): Promise<MakeUserAdminActionResult> => {
  const gate = await gateAction('admin');
  if (!gate.success) {
    return { success: false, error: gate.error };
  }

  const parsed = makeUserAdminInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: INVALID };
  }

  const { userId } = parsed.data;
  const byUserId = gate.session.user.id;
  try {
    const outcome = await AdminUserService.makeAdmin(userId, byUserId);

    return outcome === 'made' || outcome === 'already-admin'
      ? { success: true }
      : { success: false, error: refusalCopyFor(outcome) };
  } catch (error) {
    loggers.auth.error('A user could not be made an admin', error, { userId, byUserId });

    return { success: false, error: FAILED };
  }
};
