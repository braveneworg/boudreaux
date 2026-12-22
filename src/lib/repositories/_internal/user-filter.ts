/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { allOf, isPresent } from './filter-kit';

/** Has a phone number: present and not the empty string. */
const hasPhone = allOf(isPresent('phone'), { phone: { $ne: '' } });

/**
 * User filters. A phone number counts as reachable only when it is stored,
 * non-null and non-empty. Proved by `user-filter.contract.spec.ts`.
 */
export const userFilter = {
  hasPhone,
  /** Opted in to SMS and reachable by phone. */
  smsReachable: { allowSmsNotifications: true, ...hasPhone },
} as const;
