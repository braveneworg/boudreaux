/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const ALL = ['adminUsers'] as const;

/**
 * The query keys of the admin area's list of users (`/admin/users`).
 * Reached as `queryKeys.adminUsers`.
 */
export const adminUserQueryKeys = {
  /** The root: invalidate it after a user's role changes. */
  all: ALL,
  /** One search of the users, every page of it. */
  list: (search = '') => [...ALL, 'list', search.trim().toLowerCase()] as const,
};
