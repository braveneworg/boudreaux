// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook } from '@testing-library/react';

import { useBoardNow } from './use-board-now';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T15:45:20.000Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useBoardNow', () => {
  it('answers the present, to the minute', () => {
    const { result } = renderHook(() => useBoardNow());

    expect(result.current).toBe(Date.parse('2026-12-17T15:45:00.000Z'));
  });

  it('moves on as the minutes pass, so an age stays true on an open page', () => {
    const { result } = renderHook(() => useBoardNow());

    act(() => {
      vi.advanceTimersByTime(120_000);
    });

    expect(result.current).toBe(Date.parse('2026-12-17T15:47:00.000Z'));
  });

  it('keeps one clock for every reader of it, and stops it with the last', () => {
    const first = renderHook(() => useBoardNow());
    const second = renderHook(() => useBoardNow());

    expect(vi.getTimerCount()).toBe(1);

    first.unmount();
    second.unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
