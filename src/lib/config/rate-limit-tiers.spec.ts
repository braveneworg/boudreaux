// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_AMBIENT_REFRESH_MS, BOARD_REFRESH_MS } from '@/lib/constants/board';

import { BOARD_READ_LIMIT } from './rate-limit-tiers';

const MINUTE_MS = 60_000;

describe('the message board read limit', () => {
  // One reader with a topic open: its messages on the fast interval; the
  // topic list, the topic's header and the viewer's counts on the slow one.
  const perReader = MINUTE_MS / BOARD_REFRESH_MS + 3 * (MINUTE_MS / BOARD_AMBIENT_REFRESH_MS);

  it('lets twenty readers behind one address keep an open topic current', () => {
    expect(BOARD_READ_LIMIT / perReader).toBeGreaterThanOrEqual(20);
  });

  it('still lets them when each also has a thread open', () => {
    const withThread = perReader + MINUTE_MS / BOARD_REFRESH_MS;

    expect(BOARD_READ_LIMIT / withThread).toBeGreaterThanOrEqual(15);
  });
});
