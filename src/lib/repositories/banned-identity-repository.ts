/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';

import { banWhere } from './_internal/ban-where';
import { allOf } from './_internal/where-kit';

interface MatchActiveBanParams {
  userId?: string | null;
  email?: string | null;
  fingerprintHash?: string | null;
}

/**
 * Reads {@link BannedIdentity} for the check at sign-in. A ban record is
 * "active" when `unbannedAt` is null or missing. Nothing in the app adds or
 * lifts one: the live chat's admin screen did, and went with it (ADR-0032).
 */
export class BannedIdentityRepository {
  /**
   * Return the first active ban whose userId, email, or fingerprint
   * hash matches the request. Returns `null` when none match.
   *
   * The OR-list is built dynamically so callers only check the signals
   * they actually have (e.g., signup has no userId yet).
   */
  static async findActiveMatch({ userId, email, fingerprintHash }: MatchActiveBanParams) {
    const or: Array<Record<string, unknown>> = [];
    if (userId) or.push({ userId });
    if (email) or.push({ email: email.trim().toLowerCase() });
    if (fingerprintHash) or.push({ fingerprintHash });
    if (or.length === 0) return null;

    return prisma.bannedIdentity.findFirst({
      where: allOf(banWhere.active, { OR: or }),
      orderBy: { bannedAt: 'desc' },
    });
  }
}
