/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { STALE_JOB_MS } from '@/utils/async-job-lifecycle';

import { mayBeginRunFilter } from './async-job-filter';

describe('mayBeginRunFilter', () => {
  it('lets a run begin unless the job is processing with a fresh start', () => {
    const now = new Date('2026-10-03T12:00:00.000Z');

    expect(mayBeginRunFilter('bioStatus', 'bioStartedAt', now)).toEqual({
      $or: [
        { bioStatus: { $ne: 'processing' } },
        { bioStartedAt: null },
        { bioStartedAt: { $lt: new Date(now.getTime() - STALE_JOB_MS) } },
      ],
    });
  });
});
