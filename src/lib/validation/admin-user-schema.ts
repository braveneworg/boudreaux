/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { paginatedResponseSchema } from './pagination-schema';
import { objectId } from './primitives';

/** How many users one page holds, and what the route sends when none is asked for. */
export const ADMIN_USERS_PAGE_SIZE = 24;

/** The most users one request may ask for. */
const ADMIN_USERS_MAX_TAKE = 100;

/** The longest search the users list accepts; its search box holds no more. */
export const ADMIN_USERS_SEARCH_MAX = 100;

/**
 * The query of `GET /api/admin/users`: part of a username or an email, where
 * the page starts and how long it is. The numbers arrive as text in the
 * address and are read as numbers.
 */
export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(ADMIN_USERS_SEARCH_MAX).optional(),
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce.number().int().min(1).max(ADMIN_USERS_MAX_TAKE).default(ADMIN_USERS_PAGE_SIZE),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

/** A user as the admins' list shows them. */
export const adminUserDtoSchema = z.object({
  userId: z.string(),
  username: z.string().nullable(),
  email: z.string(),
  isAdmin: z.boolean(),
  isBanned: z.boolean(),
  joinedAt: z.string(),
});

export type AdminUserDto = z.infer<typeof adminUserDtoSchema>;

/** One page of users, as `GET /api/admin/users` answers. */
export const adminUsersResponseSchema = paginatedResponseSchema(adminUserDtoSchema);

export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>;

/**
 * What the make-admin action takes: the user and nothing else. It names no
 * role, so the action can grant the admin role and no other.
 */
export const makeUserAdminInputSchema = z.object({ userId: objectId });
