// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { animate } from 'motion/mini';

import { enterFromAbove, enterFromTheRight, fadeInQuickly, fadeOutQuickly } from './board-motion';

vi.mock('motion/mini', () => ({ animate: vi.fn(async () => undefined) }));

const animated = vi.mocked(animate);

/** Each element animated, with what was animated and for how long, in seconds. */
const animations = (): Array<[Element, object, number]> =>
  animated.mock.calls.map((call) => {
    const [element, keyframes, { duration }] = call as unknown as [
      Element,
      object,
      { duration: number },
    ];

    return [element, keyframes, duration];
  });

const box = (element: Element, top: number, bottom: number): void => {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top, bottom } as DOMRect);
};

const listOf = (rows: number): { list: HTMLElement; rows: HTMLElement[] } => {
  const list = document.createElement('ul');
  const made = Array.from({ length: rows }, () => {
    const row = document.createElement('li');
    row.animate = vi.fn();
    list.append(row);

    return row;
  });

  return { list, rows: made };
};

beforeEach(() => {
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
});

describe('enterFromTheRight', () => {
  it('slides a message in from the right, quicker than it fades in', () => {
    const [row] = listOf(1).rows as [HTMLElement];

    enterFromTheRight(row);

    const [slide, fade] = animations();
    expect(slide?.[1]).toEqual({ transform: ['translateX(28px)', 'none'] });
    expect(fade?.[1]).toEqual({ opacity: [0, 1] });
    expect(slide?.[2]).toBeLessThan(fade?.[2] ?? 0);
  });

  it('leaves nothing of the animation on the message', async () => {
    const [row] = listOf(1).rows as [HTMLElement];
    row.style.transform = 'none';
    row.style.opacity = '1';

    enterFromTheRight(row);
    await Promise.resolve();

    expect(row.getAttribute('style') ?? '').toBe('');
  });

  it('moves nothing for a reader who asked for less motion', () => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const [row] = listOf(1).rows as [HTMLElement];

    enterFromTheRight(row);

    expect(animated).not.toHaveBeenCalled();
  });

  it('moves nothing in a browser that cannot animate', () => {
    enterFromTheRight(document.createElement('li'));

    expect(animated).not.toHaveBeenCalled();
  });
});

describe('enterFromAbove', () => {
  it('slides a topic down into place while those under it make room', () => {
    const { list, rows } = listOf(3);
    const [above, row, under] = rows as [HTMLElement, HTMLElement, HTMLElement];
    box(list, 100, 700);
    box(row, 170, 240);

    enterFromAbove(row, list);

    expect(animations().map(([element, keyframes]) => [element, keyframes])).toEqual([
      [row, { transform: ['translateY(-40px)', 'none'] }],
      [row, { opacity: [0, 1] }],
      [under, { transform: ['translateY(-70px)', 'none'] }],
    ]);
    expect(animations().some(([element]) => element === above)).toBe(false);
  });

  it('moves nothing for a topic above what the reader has scrolled to', () => {
    const { list, rows } = listOf(2);
    box(list, 100, 700);
    box(rows[0] as HTMLElement, -70, 0);

    enterFromAbove(rows[0] as HTMLElement, list);

    expect(animated).not.toHaveBeenCalled();
  });
});

describe('fadeInQuickly', () => {
  it('brings what the reader asked for into view in a fraction of the time a new message takes', () => {
    const [shown] = listOf(1).rows as [HTMLElement];
    const [arrived] = listOf(1).rows as [HTMLElement];

    fadeInQuickly(shown);
    enterFromTheRight(arrived);

    const [quick, , unhurried] = animations();
    expect(quick?.[1]).toEqual({ opacity: [0, 1] });
    expect(quick?.[2]).toBeLessThan((unhurried?.[2] ?? 0) / 2);
  });

  it('leaves nothing of the animation on it', async () => {
    const [shown] = listOf(1).rows as [HTMLElement];
    shown.style.opacity = '1';

    fadeInQuickly(shown);
    await Promise.resolve();

    expect(shown.getAttribute('style') ?? '').toBe('');
  });

  it('moves nothing for a reader who asked for less motion', () => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const [shown] = listOf(1).rows as [HTMLElement];

    fadeInQuickly(shown);

    expect(animated).not.toHaveBeenCalled();
  });
});

describe('fadeOutQuickly', () => {
  it('takes it out of view as quickly as it came, and settles once it is gone', async () => {
    const [shown] = listOf(1).rows as [HTMLElement];
    const faded = Promise.withResolvers<undefined>();
    animated.mockReturnValueOnce(faded.promise as never);
    const settled = vi.fn();

    const gone = fadeOutQuickly(shown).then(settled);
    await Promise.resolve();
    const [[, keyframes, seconds]] = animations() as [[Element, object, number]];
    fadeInQuickly(shown);

    expect(keyframes).toEqual({ opacity: [1, 0] });
    expect(seconds).toBe(animations()[1]?.[2]);
    expect(settled).not.toHaveBeenCalled();

    faded.resolve(undefined);
    await gone;

    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('settles at once, moving nothing, for a reader who asked for less motion', async () => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const [shown] = listOf(1).rows as [HTMLElement];

    await fadeOutQuickly(shown);

    expect(animated).not.toHaveBeenCalled();
  });

  it('settles at once in a browser that cannot animate', async () => {
    await fadeOutQuickly(document.createElement('div'));

    expect(animated).not.toHaveBeenCalled();
  });
});
