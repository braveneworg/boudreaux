/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BetterAuthOptions } from 'better-auth';

type AdditionalFields = NonNullable<NonNullable<BetterAuthOptions['user']>['additionalFields']>;

const FLAG_OFF_BY_DEFAULT = {
  type: 'boolean',
  required: false,
  input: false,
  defaultValue: false,
} as const;

/**
 * The `User` fields better-auth reads or writes beside its own. It drops a
 * field it is not told about without a word, so whatever a database hook sets
 * on a new user has to be named here. All are the server's: `input: false`
 * keeps users from writing them through better-auth's updateUser.
 */
export const userAdditionalFields = {
  role: { type: 'string', required: false, input: false },
  // On the session, so the client `useSession()` can render the `@username`
  // profile link. Written only by the change-username action, which checks that
  // it is free.
  username: { type: 'string', required: false, input: false },
  termsAcceptedAt: { type: 'date', required: false, input: false },
  // What was agreed to on the signup card (`userCreateBeforeHook`), else `false`:
  // better-auth stores past the Mongoose schema, which says the same.
  termsAndConditions: FLAG_OFF_BY_DEFAULT,
  allowSmsNotifications: FLAG_OFF_BY_DEFAULT,
  allowEmailNotifications: FLAG_OFF_BY_DEFAULT,
} as const satisfies AdditionalFields;
