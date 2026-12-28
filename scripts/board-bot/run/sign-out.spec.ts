/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { signEveryoneOut } from './sign-out';

import type { ToolDatabase } from '../../database/open-database';

const NO_PAUSE = 0;

/** A database that answers after so many refusals. */
const databaseAfter = (refusals: number) => {
  let asked = 0;
  const find = vi.fn(async () => {
    asked += 1;
    if (asked <= refusals) throw new Error('connection closed');
    return [];
  });
  // Safe: with no bots stored, all that ending a run asks for.
  return { database: { find } as unknown as ToolDatabase, find };
};

describe('signEveryoneOut', () => {
  it('tries again while the database does not answer', async () => {
    const warn = vi.fn();
    const { database, find } = databaseAfter(2);

    await signEveryoneOut(database, { warn, pauseMs: NO_PAUSE });

    expect(find).toHaveBeenCalledTimes(3);
    expect(warn).not.toHaveBeenCalled();
  });

  it('says loudly what is left open when it cannot, whatever else ended the run', async () => {
    const warn = vi.fn();
    const { database } = databaseAfter(Infinity);

    await expect(signEveryoneOut(database, { warn, pauseMs: NO_PAUSE })).rejects.toThrow(
      'connection closed'
    );

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'THE BOTS ARE STILL SIGNED IN, one as an admin and three as moderators. Run this again.'
    );
  });
});
