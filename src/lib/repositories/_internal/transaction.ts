/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataConnection } from '@/lib/mongoose';

import type { ClientSession } from 'mongoose';

/**
 * Run `work` in one transaction (ADR-0036): every write it passes `session`
 * to is kept, or none is. When MongoDB reports a transient error, such as a
 * write conflict lost to another transaction, the whole of `work` runs again,
 * after a growing pause, for up to 120 seconds; MongoDB's driver does that
 * retrying (`withTransaction`). So `work` may run more than once, and must
 * let errors through as MongoDB threw them: translating one inside would hide
 * the label the retry looks for. A failure leaves here as it was thrown, the
 * driver's, Mongoose's or a `DataError` the work raised: the edge of the
 * repository that called (`repository()`, ADR-0037) translates it.
 */
export const runTransaction = <T>(work: (session: ClientSession) => Promise<T>): Promise<T> =>
  dataConnection().transaction(work);
