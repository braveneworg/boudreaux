/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isUnset } from './filter-kit';

/**
 * Release-purchase filters. A refund stamps `refundedAt`; a purchase that was
 * never refunded usually has no `refundedAt` field at all, which a MongoDB
 * filter reads as null. A refunded purchase entitles nothing (ADR-0018).
 * Proved by `purchase-filter.contract.spec.ts`.
 */
export const purchaseFilter = {
  /** Active: not refunded — `refundedAt` null or absent. */
  active: isUnset('refundedAt'),
} as const;
