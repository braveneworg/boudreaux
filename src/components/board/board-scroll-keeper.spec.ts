// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardScrollKeeper } from './board-scroll-keeper';

// How a reader sees it is in `use-board-scroll.spec.tsx`. Here is what it does
// while a smooth scroll is on its way, and before there is anything to scroll.

const viewportOf = (size: { scrollHeight: number }): HTMLElement => {
  const viewport = document.createElement('div');
  Object.defineProperties(viewport, {
    scrollHeight: { get: () => size.scrollHeight },
    clientHeight: { get: () => 400 },
  });

  return viewport;
};

/** Put messages in the list, each with its top this far down it. */
const drawAt = (viewport: HTMLElement, ...rows: Array<[id: string, top: number]>): void => {
  viewport.replaceChildren(
    ...rows.map(([id, top]) => {
      const row = document.createElement('div');
      row.dataset.boardMessage = id;
      row.getBoundingClientRect = () => ({ top: top - viewport.scrollTop }) as DOMRect;
      return row;
    })
  );
};

const shown = (...ids: string[]) => ({ topicId: 't1', ids, jumpToken: 0 });

beforeEach(() => {
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BoardScrollKeeper', () => {
  it('leaves a list with no messages at its top when it grows', () => {
    const viewport = viewportOf({ scrollHeight: 1000 });
    const keeper = new BoardScrollKeeper(vi.fn());
    keeper.place(viewport, shown());

    keeper.resized(viewport);

    expect(viewport.scrollTop).toBe(0);
  });

  it('goes to the top when a topic with no messages takes the place of one', () => {
    const viewport = viewportOf({ scrollHeight: 1000 });
    const keeper = new BoardScrollKeeper(vi.fn());
    keeper.place(viewport, shown('m1'));

    keeper.place(viewport, { ...shown(), topicId: 't2' });

    expect(viewport.scrollTop).toBe(0);
  });

  it('keeps a reader on their message when one above it is removed', () => {
    const viewport = viewportOf({ scrollHeight: 1000 });
    const keeper = new BoardScrollKeeper(vi.fn());
    drawAt(viewport, ['m1', 0], ['m2', 100], ['m3', 300], ['m4', 800]);
    keeper.place(viewport, shown('m1', 'm2', 'm3', 'm4'));
    viewport.scrollTop = 350;
    keeper.scrolled(viewport);

    drawAt(viewport, ['m1', 0], ['m3', 100], ['m4', 600]);
    keeper.place(viewport, shown('m1', 'm3', 'm4'));

    expect(viewport.scrollTop).toBe(150);
  });

  it('moves a reader near the end once when the browser has already pulled the list up', () => {
    const size = { scrollHeight: 1000 };
    const viewport = viewportOf(size);
    const keeper = new BoardScrollKeeper(vi.fn());
    drawAt(viewport, ['m1', 0], ['m2', 100], ['m3', 228], ['m4', 700]);
    keeper.place(viewport, shown('m1', 'm2', 'm3', 'm4'));
    viewport.scrollTop = 490;
    keeper.scrolled(viewport);

    // Without m2 the list ends 128 sooner, at 472: the browser takes it there by itself.
    size.scrollHeight = 872;
    viewport.scrollTop = 472;
    drawAt(viewport, ['m1', 0], ['m3', 100], ['m4', 572]);
    keeper.place(viewport, shown('m1', 'm3', 'm4'));

    expect(viewport.scrollTop).toBe(490 - 128);
  });

  it('goes to the bottom of a list with no messages in it', () => {
    const viewport = viewportOf({ scrollHeight: 1000 });
    const keeper = new BoardScrollKeeper(vi.fn());
    keeper.place(viewport, shown());
    viewport.scrollTop = 0;

    keeper.goToNewest(viewport);
    vi.advanceTimersByTime(2000);

    expect(viewport.scrollTop).toBe(600);
  });

  it('does not cut a smooth scroll short when the list grows under it', () => {
    const size = { scrollHeight: 1000 };
    const viewport = viewportOf(size);
    const keeper = new BoardScrollKeeper(vi.fn());
    keeper.place(viewport, shown('m1'));
    size.scrollHeight = 1300;
    keeper.place(viewport, shown('m1', 'm2'));
    vi.advanceTimersByTime(32);
    const onItsWay = viewport.scrollTop;
    size.scrollHeight = 1400;

    keeper.resized(viewport);
    expect(viewport.scrollTop).toBe(onItsWay);

    vi.advanceTimersByTime(2000);
    expect(viewport.scrollTop).toBe(1000);
  });
});
