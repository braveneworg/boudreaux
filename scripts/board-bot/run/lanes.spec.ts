/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { inLanes, withTries } from './lanes';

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

  it('never does two jobs for the same bot at once, and leaves none out', async () => {
    const jobs = ['a1', 'a2', 'a3', 'b1', 'c1', 'c2'];
    const busy = new Set<string>();
    const clashes: string[] = [];
    const done: string[] = [];

    await inLanes(
      jobs,
      3,
      async (job) => {
        const bot = job.charAt(0);
        if (busy.has(bot)) clashes.push(job);
        busy.add(bot);
        await Promise.resolve();
        busy.delete(bot);
        done.push(job);
      },
      (job) => job.charAt(0)
    );

    expect(clashes).toEqual([]);
    expect(done.sort()).toEqual(jobs);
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

  it('stops only once nobody is at work any more', async () => {
    let atWork = 0;
    const run = async (job: number): Promise<void> => {
      atWork += 1;
      // The last lane is still at it when the others have given up.
      for (let turn = 0; turn < (job === 0 ? 50 : 1); turn += 1) await Promise.resolve();
      atWork -= 1;
      throw new Error('no answer');
    };

    await expect(
      inLanes(
        Array.from({ length: 50 }, (_, index) => index),
        3,
        run
      )
    ).rejects.toThrow('in a row failed');

    expect(atWork).toBe(0);
  });
});

describe('withTries', () => {
  it('goes on once a try succeeds', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);

    await withTries(3, run);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('gives up after the last try, with its reason', async () => {
    const run = vi.fn(async () => Promise.reject(new Error('offline')));

    await expect(withTries(3, run)).rejects.toThrow('offline');
    expect(run).toHaveBeenCalledTimes(3);
  });
});
