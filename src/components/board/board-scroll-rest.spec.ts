// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { whenScrollRests } from './board-scroll-rest';

const watched = () => {
  const list = document.createElement('div');
  const onRest = vi.fn();
  const stop = whenScrollRests(list, onRest);

  return { onRest, stop, scroll: () => list.dispatchEvent(new Event('scroll')) };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('whenScrollRests', () => {
  it('calls once, when a scroll has come to rest', () => {
    const { onRest, scroll } = watched();

    scroll();
    vi.advanceTimersByTime(100);
    scroll();
    vi.advanceTimersByTime(100);
    expect(onRest).not.toHaveBeenCalled();

    vi.advanceTimersByTime(100);
    expect(onRest).toHaveBeenCalledTimes(1);
  });

  it('calls for nothing once it is stopped, even a scroll under way', () => {
    const { onRest, scroll, stop } = watched();
    scroll();

    stop();
    scroll();
    vi.advanceTimersByTime(1000);

    expect(onRest).not.toHaveBeenCalled();
  });
});
