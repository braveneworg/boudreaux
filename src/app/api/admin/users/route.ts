/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withAdmin } from '@/lib/decorators/with-auth';
import { AdminUserService } from '@/lib/services/admin-user-service';
import { loggers } from '@/lib/utils/logger';
import { adminUsersQuerySchema, type AdminUsersResponse } from '@/lib/validation/admin-user-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/users
 *
 * One page of the site's users, the last to join first, each with their
 * username, email, joining time, and whether they are an admin or banned.
 * Admins only.
 *
 * Query: `search` (part of a username or an email), `skip` (default 0) and
 * `take` (default 24, at most 100). Anything else is refused with 400; a
 * failed read answers 500 without its cause.
 */
export const GET = withAdmin(async (request: NextRequest): Promise<NextResponse> => {
  const query = adminUsersQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) {
    return NextResponse.json({ error: 'That list cannot be asked for.' }, { status: 400 });
  }

  try {
    const { rows, nextSkip } = await AdminUserService.listUsers(query.data);
    const body: AdminUsersResponse = {
      rows: rows.map(({ joinedAt, ...user }) => ({ ...user, joinedAt: joinedAt.toISOString() })),
      nextSkip,
    };

    return NextResponse.json(body);
  } catch (error) {
    loggers.auth.error('The users could not be listed', error);

    return NextResponse.json({ error: 'The users could not be loaded.' }, { status: 500 });
  }
});
