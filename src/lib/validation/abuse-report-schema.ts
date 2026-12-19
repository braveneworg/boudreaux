/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { paginatedResponseSchema } from './pagination-schema';
import { username } from './primitives';

/**
 * Payload for the public "Report abuse (anonymously)" submission.
 *
 * Anonymity is enforced server-side: the action ignores any client-
 * supplied reporter identity and uses the auth session instead. We
 * accept only the target username here.
 */
export const submitAbuseReportSchema = z.object({
  // Any name the change form can create can be reported; whitespace around
  // a pasted name is forgiven.
  reportedUsername: z.string().trim().pipe(username),
});

export type SubmitAbuseReportInput = z.infer<typeof submitAbuseReportSchema>;

/** How many reported users one page holds, and what the route sends when none is asked for. */
export const REPORTED_USERS_PAGE_SIZE = 24;

/** The most reported users one request may ask for. */
const REPORTED_USERS_MAX_TAKE = 100;

/** The longest search the reported-users list accepts; its search box holds no more. */
export const REPORTED_USERS_SEARCH_MAX = 100;

/**
 * The query of `GET /api/admin/reported-users`: part of a username or an
 * email, where the page starts and how long it is. The numbers arrive as
 * text in the address and are read as numbers.
 */
export const reportedUsersQuerySchema = z.object({
  search: z.string().trim().max(REPORTED_USERS_SEARCH_MAX).optional(),
  skip: z.coerce.number().int().min(0).default(0),
  take: z.coerce
    .number()
    .int()
    .min(1)
    .max(REPORTED_USERS_MAX_TAKE)
    .default(REPORTED_USERS_PAGE_SIZE),
});

/** A reported user as an admin sees them. Who reported them is never in it. */
export const reportedUserDtoSchema = z.object({
  userId: z.string(),
  username: z.string().nullable(),
  email: z.string(),
  reportCount: z.number(),
  latestReportedAt: z.string(),
  removedFromBoard: z.boolean(),
});

export type ReportedUserDto = z.infer<typeof reportedUserDtoSchema>;

/** One page of reported users, as `GET /api/admin/reported-users` answers. */
export const reportedUsersResponseSchema = paginatedResponseSchema(reportedUserDtoSchema);

export type ReportedUsersResponse = z.infer<typeof reportedUsersResponseSchema>;
