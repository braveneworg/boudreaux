/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withAdmin } from '@/lib/decorators/with-auth';
import { AbuseReportService } from '@/lib/services/abuse-report-service';
import { loggers } from '@/lib/utils/logger';
import {
  reportedUsersQuerySchema,
  type ReportedUsersResponse,
} from '@/lib/validation/abuse-report-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/reported-users
 *
 * One page of the users who have been reported for abuse, the most recently
 * reported first, each with how often and when, and whether a moderator has
 * removed them from the message board. Admins only.
 *
 * Query: `search` (part of a username or an email), `skip` (default 0) and
 * `take` (default 24, at most 100). Anything else is refused with 400.
 */
export const GET = withAdmin(async (request: NextRequest): Promise<NextResponse> => {
  const query = reportedUsersQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!query.success) {
    return NextResponse.json({ error: 'That list cannot be asked for.' }, { status: 400 });
  }

  try {
    const { rows, nextSkip } = await AbuseReportService.listReportedUsers(query.data);
    const body: ReportedUsersResponse = {
      rows: rows.map(
        ({ userId, username, email, reportCount, latestReportedAt, removedFromBoard }) => ({
          userId,
          username,
          email,
          reportCount,
          latestReportedAt: latestReportedAt.toISOString(),
          removedFromBoard,
        })
      ),
      nextSkip,
    };

    return NextResponse.json(body);
  } catch (error) {
    loggers.abuseReports.error('The reported users could not be listed', error);

    return NextResponse.json(
      { error: 'The reported members could not be loaded.' },
      { status: 500 }
    );
  }
});
