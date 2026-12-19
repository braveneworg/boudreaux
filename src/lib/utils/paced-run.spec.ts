/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { pacedRun } from './paced-run';

const LAG_MS = 500;
const GAP_MS = 5_000;

const run = vi.fn();

/** A paced run of `run`, half a second after it is asked for and five seconds apart. */
const paced = () => pacedRun(run, { lagMs: LAG_MS, gapMs: GAP_MS });

beforeEach(() => {
  vi.useFakeTimers();
  run.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('pacedRun', () => {
  it('does not run until it is asked', () => {
    paced();

    vi.advanceTimersByTime(LAG_MS + GAP_MS);

    expect(run).not.toHaveBeenCalled();
  });

  it('does not run before the lag is over', () => {
    paced().ask();

    vi.advanceTimersByTime(LAG_MS - 1);

    expect(run).not.toHaveBeenCalled();
  });

  it('runs when the lag is over', () => {
    paced().ask();

    vi.advanceTimersByTime(LAG_MS);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs once for everything asked during the lag', () => {
    const { ask } = paced();
    ask();
    ask();

    vi.advanceTimersByTime(LAG_MS + GAP_MS);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not run again inside the gap, however often asked', () => {
    const { ask } = paced();
    ask();
    vi.advanceTimersByTime(LAG_MS);
    ask();
    ask();

    vi.advanceTimersByTime(GAP_MS - 1);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs once more, when the gap is over, for everything asked inside it', () => {
    const { ask } = paced();
    ask();
    vi.advanceTimersByTime(LAG_MS);
    ask();
    ask();

    vi.advanceTimersByTime(GAP_MS);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keeps the gap after a run that was owed', () => {
    const { ask } = paced();
    ask();
    vi.advanceTimersByTime(LAG_MS);
    ask();
    vi.advanceTimersByTime(GAP_MS);
    ask();

    vi.advanceTimersByTime(GAP_MS - 1);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not run again after a gap in which nothing was asked', () => {
    paced().ask();

    vi.advanceTimersByTime(LAG_MS + 3 * GAP_MS);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('waits the lag again when asked after a quiet gap', () => {
    const { ask } = paced();
    ask();
    vi.advanceTimersByTime(LAG_MS + GAP_MS);
    ask();

    vi.advanceTimersByTime(LAG_MS - 1);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('gives up, when stopped, a run it was waiting to make', () => {
    const { ask, stop } = paced();
    ask();
    stop();

    vi.advanceTimersByTime(LAG_MS + GAP_MS);

    expect(run).not.toHaveBeenCalled();
  });

  it('gives up, when stopped, a run it owed', () => {
    const { ask, stop } = paced();
    ask();
    vi.advanceTimersByTime(LAG_MS);
    ask();
    stop();

    vi.advanceTimersByTime(GAP_MS);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs again when asked after being stopped', () => {
    const { ask, stop } = paced();
    ask();
    stop();
    ask();

    vi.advanceTimersByTime(LAG_MS);

    expect(run).toHaveBeenCalledTimes(1);
  });
});
