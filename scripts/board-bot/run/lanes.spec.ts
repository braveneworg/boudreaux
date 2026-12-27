/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { inLanes } from './lanes';

describe('inLanes', () => {
  it('does every job, no more at once than there are lanes', async () => {
    let running = 0;
    let most = 0;
    const done: number[] = [];

    const failures = await inLanes([1, 2, 3, 4, 5], 2, async (job) => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      done.push(job);
      running -= 1;
    });

    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(most).toBe(2);
    expect(failures).toEqual([]);
  });

  it('goes on past a job that fails, and tells of it', async () => {
    const done: number[] = [];

    const failures = await inLanes([1, 2, 3], 1, async (job) => {
      if (job === 2) throw new Error('no answer');
      done.push(job);
    });

    expect(done).toEqual([1, 3]);
    expect(failures.map(({ message }) => message)).toEqual(['no answer']);
  });

  it('stops when so many fail in a row that something is wrong with all of them', async () => {
    const run = vi.fn(async () => Promise.reject(new Error('no answer')));

    await expect(
      inLanes(
        Array.from({ length: 50 }, (_, i) => i),
        1,
        run
      )
    ).rejects.toThrow('8 in a row failed');
    expect(run).toHaveBeenCalledTimes(8);
  });
});
