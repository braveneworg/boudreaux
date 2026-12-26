// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { animate } from 'motion/mini';

import { BoardFlip } from './board-flip';

vi.mock('motion/mini', () => ({ animate: vi.fn() }));

const animated = vi.mocked(animate);
const cancel = vi.fn();

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height }) as DOMRect;

/** Something with a sheet that stretches and words that move, and where they are. */
const scene = () => {
  const root = document.createElement('div');
  const at = new Map<HTMLElement, DOMRect>();
  const part = (goes: 'move' | 'stretch', where: DOMRect): HTMLElement => {
    const element = document.createElement('div');
    element.dataset.boardFlip = goes;
    element.animate = vi.fn();
    element.getBoundingClientRect = () => at.get(element) ?? where;
    at.set(element, where);
    root.append(element);

    return element;
  };

  return {
    root,
    at,
    sheet: part('stretch', box(100, 800, 1000, 80)),
    words: part('move', box(110, 810, 980, 60)),
  };
};

const moves = (): Array<[unknown, unknown]> =>
  animated.mock.calls.map((call) => [call[0], call[1]]);

beforeEach(() => {
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
  // Still on its way, until a test says otherwise.
  const running = new Promise<void>(() => undefined);
  animated.mockReset().mockReturnValue(Object.assign(running, { cancel }) as never);
});

describe('BoardFlip', () => {
  it('stretches a sheet from its old size, and moves words without stretching them', () => {
    const { root, at, sheet, words } = scene();
    const flip = new BoardFlip();
    const before = flip.measure(root);
    at.set(sheet, box(500, 300, 800, 240));
    at.set(words, box(510, 310, 780, 220));

    flip.play(root, before);

    expect(moves()).toEqual([
      [sheet, { transform: ['translate(-400px, 500px) scale(1.25, 0.3333333333333333)', 'none'] }],
      [words, { transform: ['translate(-400px, 500px)', 'none'] }],
    ]);
  });

  it('ends one move before it starts the next', () => {
    const { root, sheet } = scene();
    const flip = new BoardFlip();
    flip.play(root, flip.measure(root));

    flip.stop();

    expect(cancel).toHaveBeenCalledTimes(2);
    expect(sheet.style.transform).toBe('');
  });

  it('leaves nothing on the parts once they have arrived', async () => {
    animated.mockImplementation(() => Object.assign(Promise.resolve(), { cancel }) as never);
    const { root, sheet } = scene();
    const flip = new BoardFlip();

    flip.play(root, flip.measure(root));
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(2));

    expect(sheet.style.transformOrigin).toBe('');
  });

  it('leaves a part that is not shown, or was not there before, where it is', () => {
    const { root, at, sheet } = scene();
    const flip = new BoardFlip();
    const before = new Map([[sheet, box(0, 0, 10, 10)]]);
    at.set(sheet, box(0, 0, 0, 0));

    flip.play(root, before);

    expect(animated).not.toHaveBeenCalled();
  });

  it('puts the parts in place at once where the browser cannot animate', () => {
    const { root, sheet, words } = scene();
    [sheet, words].forEach((part) => Reflect.set(part, 'animate', undefined));
    const flip = new BoardFlip();

    flip.play(root, flip.measure(root));

    expect(animated).not.toHaveBeenCalled();
  });

  it('moves nothing for a reader who asked for less motion', () => {
    vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const { root } = scene();
    const flip = new BoardFlip();

    flip.play(root, flip.measure(root));

    expect(animated).not.toHaveBeenCalled();
  });
});
