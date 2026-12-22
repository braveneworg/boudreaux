/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isUnset } from './filter-kit';

/**
 * Digital-format filters. Formats are soft-deleted by stamping `deletedAt`; a
 * never-deleted row usually has no `deletedAt` field at all, which a MongoDB
 * filter reads as null. Proved by `digital-format-filter.contract.spec.ts`.
 */
export const digitalFormatFilter = {
  /** Active: not soft-deleted — `deletedAt` null or absent. */
  active: isUnset('deletedAt'),
} as const;
