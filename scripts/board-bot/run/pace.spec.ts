/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardPace } from './pace';

/** A clock that waiting moves on. */
const fakeClock = () => {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
};

describe('boardPace', () => {
  it('lets a member write at once until the minute is full, and then makes them wait', async () => {
    const clock = fakeClock();
    const pace = boardPace({ perMinute: 3, ...clock });

    for (let write = 0; write < 3; write += 1) await pace.turn('side-b-bot');
    const before = clock.now();
    await pace.turn('side-b-bot');

    expect(before).toBe(0);
    expect(clock.now()).toBe(60_000);
  });

  it('counts each member for themselves', async () => {
    const clock = fakeClock();
    const pace = boardPace({ perMinute: 1, ...clock });

    await pace.turn('side-b-bot');
    await pace.turn('low-end-bot');

    expect(clock.now()).toBe(0);
  });

  it('never lets more through in any minute, whoever asks at the same time', async () => {
    const clock = fakeClock();
    const pace = boardPace({ perMinute: 2, ...clock });
    const passed: number[] = [];

    await Promise.all(
      Array.from({ length: 6 }, async () => {
        await pace.turn('side-b-bot');
        passed.push(clock.now());
      })
    );

    expect(passed.filter((time) => time < 60_000).length).toBeLessThanOrEqual(2);
  });

  it('has a member wait whose pages have read the board too often in the last minute', async () => {
    const clock = fakeClock();
    const pace = boardPace({ readsPerMinute: 3, ...clock });
    pace.read('side-b-bot');
    await clock.sleep(10_000);
    pace.read('side-b-bot');
    pace.read('side-b-bot');

    await pace.turn('low-end-bot');
    const others = clock.now();
    await pace.turn('side-b-bot');

    expect(others).toBe(10_000);
    // The first read is a minute old by then.
    expect(clock.now()).toBe(60_000);
  });
});
