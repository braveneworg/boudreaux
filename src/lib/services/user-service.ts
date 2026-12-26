/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { UserRepository } from '@/lib/repositories/user-repository';
import { DataError } from '@/lib/types/domain/errors';

/** Result of {@link UserService.updateUsername}. */
export interface UpdateUsernameResult {
  /** True when the username was successfully written. */
  success: boolean;
  /** True when the chosen username collided with an existing record. */
  duplicate: boolean;
}

export const UserService = {
  /**
   * Look up a user by email. Returns null when no match is found.
   */
  findByEmail: async (email: string) => UserRepository.findByEmail(email),

  /**
   * Update a user's username. Catches duplicate-key violations (surfaced by the
   * repository as a {@link DataError} with code `DUPLICATE`) and returns
   * `{ duplicate: true }` so callers can render a uniform "not available"
   * response without leaking the underlying data-access error.
   */
  updateUsername: async (id: string, username: string): Promise<UpdateUsernameResult> => {
    try {
      await UserRepository.updateUsername(id, username);
      return { success: true, duplicate: false };
    } catch (error) {
      if (error instanceof DataError && error.code === 'DUPLICATE') {
        return { success: false, duplicate: true };
      }
      throw error;
    }
  },
};
