// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { endGlideIn, glideTo, revealIn } from './board-glide';

/** A list 500px tall, 100px down the window, scrolled to 400. */
const listWith = (
  row: { top: number; bottom: number },
  headHeight = 0
): [HTMLElement, HTMLElement] => {
  const list = document.createElement('div');
  const head = document.createElement('div');
  const child = document.createElement('div');
  head.dataset.boardHeads = '';
  head.style.position = 'sticky';
  list.append(head, child);
  document.body.append(list);
  const rect = (element: Element, box: Partial<DOMRect>): void => {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(box as DOMRect);
  };
  rect(list, { top: 100, bottom: 600 });
  rect(head, { height: headHeight });
  rect(child, row);
  list.scrollTop = 400;

  return [list, child];
};

beforeEach(() => {
  // At once, so each case reads where the list was sent.
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
});

describe('revealIn', () => {
  it.each([
    ['leaves the list where it is for a row in view', { top: 300, bottom: 380 }, 400],
    ['scrolls down until a row below is whole', { top: 580, bottom: 660 }, 476],
    ['scrolls up to a row above', { top: 50, bottom: 90 }, 334],
    ['shows a row taller than the list from its top', { top: 300, bottom: 1300 }, 584],
  ])('%s', (_what, row, expected) => {
    const [list, child] = listWith(row);

    revealIn(list, child);

    expect(list.scrollTop).toBe(expected);
  });

  it('keeps a row clear of what stays over the list', () => {
    const [list, child] = listWith({ top: 150, bottom: 200 }, 80);

    revealIn(list, child);

    expect(list.scrollTop).toBe(354);
  });
});

describe('glideTo', () => {
  const list = (): HTMLElement => document.body.appendChild(document.createElement('div'));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  });

  afterEach(() => vi.useRealTimers());

  it('ends the glide under way when the same list is sent elsewhere', () => {
    const element = list();
    const onEnd = vi.fn();
    glideTo(element, { target: () => 900, onMove: vi.fn(), onEnd });

    glideTo(element, { target: () => 200, onMove: vi.fn(), onEnd: vi.fn() });
    expect(onEnd).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);

    expect(element.scrollTop).toBe(200);
  });

  it('can be ended by whoever has the list, and moves it no more', () => {
    const element = list();
    glideTo(element, { target: () => 900, onMove: vi.fn(), onEnd: vi.fn() });

    endGlideIn(element);
    vi.advanceTimersByTime(1000);

    expect(element.scrollTop).toBe(0);
  });
});
