/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';

import { banFilter } from './_internal/ban-filter';
import { allOf } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { toRow, type Row } from './_internal/stored-rows';

interface MatchActiveBanParams {
  userId?: string | null;
  email?: string | null;
  fingerprintHash?: string | null;
}

/** The filter of each signal the caller has: signup has no userId yet. */
const signalsOf = ({ userId, email, fingerprintHash }: MatchActiveBanParams): object[] => [
  ...(userId ? [{ userId }] : []),
  ...(email ? [{ email: email.trim().toLowerCase() }] : []),
  ...(fingerprintHash ? [{ fingerprintHash }] : []),
];

/**
 * Reads bans for the check at sign-in. A ban record is "active" when
 * `unbannedAt` is null or missing. Nothing in the app adds or lifts one: the
 * live chat's admin screen did, and went with it (ADR-0032). Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const BannedIdentityRepository = repository({
  /**
   * Return the newest active ban whose userId, email, or fingerprint
   * hash matches the request. Returns `null` when none match.
   */
  findActiveMatch: async (params: MatchActiveBanParams): Promise<Row<'bannedIdentity'> | null> => {
    const signals = signalsOf(params);
    if (signals.length === 0) return null;

    const stored = await dataModel('bannedIdentity')
      .findOne(allOf(banFilter.active, { $or: signals }))
      .sort({ bannedAt: -1 })
      .lean();
    return stored && toRow('bannedIdentity', stored);
  },
});
