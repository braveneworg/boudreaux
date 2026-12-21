/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';

/**
 * Banned-identity filters. A ban is lifted by stamping `unbannedAt`; the row
 * is kept for audit. Proved by `ban-filter.contract.spec.ts`.
 */
export const banFilter = {
  /** Active: not lifted — `unbannedAt` null or absent. */
  active: isUnset('unbannedAt'),
  /** Lifted: `unbannedAt` holds a date. */
  lifted: isPresent('unbannedAt'),
} as const;
