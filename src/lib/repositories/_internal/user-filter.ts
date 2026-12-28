/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { allOf, containsText, isPresent, isUnsetOr } from './filter-kit';

/** Has a phone number: present and not the empty string. */
const hasPhone = allOf(isPresent('phone'), { phone: { $ne: '' } });

/** The users a search finds: whose username or email contains it; all for a blank one. */
const matching = (search: string | undefined): object => {
  const term = search?.trim();
  return term ? { $or: [{ username: containsText(term) }, { email: containsText(term) }] } : {};
};

/**
 * User filters. A phone number counts as reachable only when it is stored,
 * non-null and non-empty. Proved by `user-filter.contract.spec.ts`; the
 * search by `text-search.contract.spec.ts`.
 */
export const userFilter = {
  hasPhone,
  /** Opted in to SMS and reachable by phone. */
  smsReachable: { allowSmsNotifications: true, ...hasPhone },
  /** Not banned: the ban flag is off, or was never stored. */
  notBanned: isUnsetOr('banned', false),
  matching,
} as const;
