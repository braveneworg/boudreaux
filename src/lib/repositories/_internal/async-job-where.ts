/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { STALE_JOB_MS } from '@/utils/async-job-lifecycle';

import { isUnset as isUnsetFilter } from './filter-kit';
import { isUnset } from './where-kit';

/**
 * The runner gate as a Prisma `where`, so a runner can claim a job with ONE
 * conditional write instead of read-then-write: a job may begin unless it is
 * `processing` with a start fresher than the stale window. `pending` is the trigger's handoff and never blocks; an in-flight
 * job with no recorded start reads as abandoned (see the lifecycle module).
 * Two runners racing for one job both pass a read; only one passes this
 * write. Proved by `async-job-where.contract.spec.ts`.
 */
export const mayBeginRunWhere = <S extends string, T extends string>(
  statusField: S,
  startedAtField: T,
  now: Date
): MayBeginRunWhere<S, T> =>
  ({
    OR: [
      { [statusField]: { not: 'processing' } },
      // `not` excludes an absent field and a bare null misses it (see the
      // where-kit): both storages of "never ran" must begin.
      ...isUnset(statusField).OR,
      ...isUnset(startedAtField).OR,
      { [startedAtField]: { lt: new Date(now.getTime() - STALE_JOB_MS) } },
    ],
  }) as MayBeginRunWhere<S, T>;

type MayBeginRunWhere<S extends string, T extends string> = {
  OR: Array<
    | Record<S, { not: 'processing' } | null | { isSet: false }>
    | Record<T, { lt: Date } | null | { isSet: false }>
  >;
};

/**
 * The runner gate as a Mongo filter, for the repositories on Mongoose: the
 * same jobs as {@link mayBeginRunWhere}. A Mongo filter needs no extra
 * clause for "never ran": `$ne` matches an absent or null status, and a
 * null start matches an absent one. Proved by
 * `async-job-where.contract.spec.ts`.
 */
export const mayBeginRunFilter = <S extends string, T extends string>(
  statusField: S,
  startedAtField: T,
  now: Date
): MayBeginRunFilter<S, T> => ({
  $or: [
    // Safe: a computed key's object type widens to an index signature;
    // the key is `statusField`, so the record is exactly this one field.
    { [statusField]: { $ne: 'processing' } } as Record<S, { $ne: 'processing' }>,
    isUnsetFilter(startedAtField),
    // Safe: as above, the key is `startedAtField`.
    { [startedAtField]: { $lt: new Date(now.getTime() - STALE_JOB_MS) } } as Record<
      T,
      { $lt: Date }
    >,
  ],
});

type MayBeginRunFilter<S extends string, T extends string> = {
  $or: [Record<S, { $ne: 'processing' }>, Record<T, null>, Record<T, { $lt: Date }>];
};
