// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { loggers } from '@/lib/utils/logger';

import { signalBoardChange, onBoardChange } from './board-change-signal';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));

const stops: Array<() => void> = [];

/** Listen until the test ends. */
const listen = (listener: () => void = vi.fn()): (() => void) => {
  const stop = onBoardChange(listener);
  stops.push(stop);

  return stop;
};

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.mocked(loggers.board.warn).mockReset();
});

describe('the board change signal', () => {
  it('tells a listener of each change', () => {
    const listener = vi.fn();
    listen(listener);

    signalBoardChange();
    signalBoardChange();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('tells every listener', () => {
    const listeners = [vi.fn(), vi.fn()];
    listeners.forEach((listener) => listen(listener));

    signalBoardChange();

    expect(listeners.map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
  });

  it('tells a listener that has left nothing more', () => {
    const listener = vi.fn();
    const stop = listen(listener);

    stop();
    signalBoardChange();

    expect(listener).not.toHaveBeenCalled();
  });

  it('goes on to the next listener when one throws, so a broken stream stops nobody else', () => {
    const next = vi.fn();
    listen(() => {
      throw new Error('stream closed');
    });
    listen(next);

    signalBoardChange();

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('notes a listener that threw', () => {
    listen(() => {
      throw new Error('stream closed');
    });

    signalBoardChange();

    expect(vi.mocked(loggers.board.warn).mock.calls).toEqual([
      ['A board change listener failed', { error: 'stream closed' }],
    ]);
  });

  it('reaches a listener through every copy of the module the server loads', async () => {
    const listener = vi.fn();
    listen(listener);
    vi.resetModules();
    const anotherCopy = await import('./board-change-signal');

    anotherCopy.signalBoardChange();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
