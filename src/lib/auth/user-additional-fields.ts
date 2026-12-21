/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BetterAuthOptions } from 'better-auth';

type AdditionalFields = NonNullable<NonNullable<BetterAuthOptions['user']>['additionalFields']>;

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
  // What was agreed to on the signup card (`userCreateBeforeHook`). The profile
  // form fills its two opt-in toggles from the session and saves both back, so an
  // opt-in kept off the session would be lost at the first save.
  termsAndConditions: { type: 'boolean', required: false, input: false },
  allowSmsNotifications: { type: 'boolean', required: false, input: false },
  allowEmailNotifications: { type: 'boolean', required: false, input: false },
} as const satisfies AdditionalFields;
