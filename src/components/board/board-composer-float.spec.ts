// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardComposerFloat } from './board-composer-float';

// Where it goes is worked out in `board-composer-place.spec.ts`. This is what
// is written to the box as it is lifted, dragged and put back.

const rect = (left: number, top: number, right: number, bottom: number): DOMRect =>
  ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;

/** How far the box is moved from where it rests, as a browser would show it. */
const movedBy = (box: HTMLElement): [x: number, y: number] => {
  const [, x = '0', y = '0'] = /translate3d\((-?\d+)px, (-?\d+)px/.exec(box.style.transform) ?? [];

  return [Number(x), Number(y)];
};

const element = (attribute: string, within?: HTMLElement): HTMLElement => {
  const made = document.createElement('div');
  made.setAttribute(attribute, '');
  within?.append(made);

  return made;
};

/** A frame of 1000 by 800 with a list in it, and a composer that rests at its lower right. */
const scene = ({ messages = 1, hasField = true, scrollTop = 0 } = {}) => {
  const frame = element('data-board-frame');
  const panel = element('data-board-panel', frame);
  panel.dataset.boardPanel = 'messages';
  const list = element('data-board-scroller', panel);
  const slot = element('data-slot', frame);
  const box = element('data-board-composer', slot);
  frame.getBoundingClientRect = () => rect(0, 0, 1000, 800);
  list.getBoundingClientRect = () => rect(300, 100, 1000, 700);
  slot.getBoundingClientRect = () => rect(0, 700, 1000, 800);
  Object.defineProperty(list, 'scrollHeight', { value: 2000 });
  list.scrollTop = scrollTop;
  Object.defineProperty(list, 'clientHeight', { value: 600 });
  /** How far up from the end of the list the last message and its votes begin. */
  const heights = { last: 100, votes: 0 };
  const end = 2100 - scrollTop;
  Array.from({ length: messages }, () => {
    const row = element('data-board-message', list);
    row.getBoundingClientRect = () => rect(300, end - heights.last, 1000, end);
    element('data-board-votes', row).getBoundingClientRect = () =>
      rect(360, end - heights.votes, 1000, end);
  });
  if (hasField) {
    const field = element('contenteditable', box);
    field.setAttribute('contenteditable', 'true');
  }
  box.getBoundingClientRect = () => {
    const [x, y] = movedBy(box);

    return rect(500 + x, 400 + y, 900 + x, 600 + y);
  };

  return { box, slot, heights, float: new BoardComposerFloat(box, slot) };
};

const lifted = (options?: Parameters<typeof scene>[0]) => {
  const made = scene(options);
  made.float.lift(made.float.measure());

  return made;
};

beforeEach(() => {
  // Asked for less motion, so nothing here waits on an animation.
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(globalThis.matchMedia).mockReturnValue({ matches: false } as MediaQueryList);
});

describe('BoardComposerFloat', () => {
  it('has room only in a board with messages in it', () => {
    const alone = new BoardComposerFloat(element('a'), element('b'));

    expect(alone.hasRoom).toBe(false);
    expect(scene().float.hasRoom).toBe(true);
  });

  it('changes nothing when it is lifted where there is no board', () => {
    const box = element('a');
    const alone = new BoardComposerFloat(box, element('b'));

    alone.lift(alone.measure());
    alone.moveBy({ x: 10, y: 10 });

    expect(box.style.left).toBe('');
    expect(box.style.transform).toBe('');
  });

  it('is put lower in a topic with no messages than over a last message', () => {
    const bottomOf = (messages: number): number =>
      Number.parseFloat(lifted({ messages }).box.style.bottom);

    expect(bottomOf(0)).toBe(bottomOf(1) - 100);
  });

  it('goes over the votes of a last message with a long thread open under them', () => {
    const { box, heights, float } = lifted();
    heights.last = 400;
    float.resettle();
    const overItsEnd = Number.parseFloat(box.style.bottom);

    heights.votes = 300;
    float.resettle();

    expect(Number.parseFloat(box.style.bottom)).toBeGreaterThan(overItsEnd);
  });

  it('goes over a message where it is on screen, when the list is not at its end', () => {
    // The message ends at 700 once the list is at its end, 50 lower now.
    const { box } = lifted({ scrollTop: 1350 });

    expect(Number.parseFloat(box.style.bottom)).toBe(800 - (650 - 24));
  });

  it('sizes the field, and does without one', () => {
    expect(lifted().box.style.getPropertyValue('--board-field-most')).toMatch(/px$/);
    expect(lifted({ hasField: false }).box.style.getPropertyValue('--board-field-most')).toBe('');
  });

  it('follows the pointer, once a frame', () => {
    const { box, float } = lifted();
    const grip = float.grab({ x: 600, y: 410 });

    grip.move({ x: 590, y: 400 });
    grip.move({ x: 550, y: 360 });
    expect(movedBy(box)).toEqual([0, 0]);

    vi.advanceTimersToNextFrame();
    expect(movedBy(box)).toEqual([-50, -50]);
  });

  it('goes on from where it was left when it is taken hold of again', () => {
    const { box, float } = lifted();
    float.moveBy({ x: -20, y: -30 });

    float.grab({ x: 0, y: 0 }).move({ x: -10, y: 0 });
    vi.advanceTimersToNextFrame();

    expect(movedBy(box)).toEqual([-30, -30]);
  });

  it('moves up with a last message that grows, unless the reader put it somewhere', () => {
    const { box, float, heights } = lifted();
    const bottom = Number.parseFloat(box.style.bottom);

    heights.last = 140;
    float.resettle();
    expect(Number.parseFloat(box.style.bottom)).toBe(bottom + 40);

    float.moveBy({ x: -20, y: -30 });
    heights.last = 180;
    float.resettle();
    expect(Number.parseFloat(box.style.bottom)).toBe(bottom + 40);
    expect(movedBy(box)).toEqual([-20, -30]);
  });

  it('goes back to where it was lifted to', () => {
    const { box, float } = lifted();
    float.moveBy({ x: -20, y: -30 });

    float.recentre();

    expect(box.style.transform).toBe('');
  });

  it('goes back over the last message there is by then', () => {
    const { box, float, heights } = lifted();
    const bottom = Number.parseFloat(box.style.bottom);
    float.moveBy({ x: -20, y: -30 });
    heights.last = 140;
    float.resettle();

    float.recentre();

    expect(box.style.transform).toBe('');
    expect(Number.parseFloat(box.style.bottom)).toBe(bottom + 40);
  });

  it('goes back all the way when it had grown too tall for there', () => {
    const { box, float } = lifted();
    float.moveBy({ x: -20, y: -30 });
    // As tall as the frame lets a dragged one be, until the field is sized for its place again.
    const sized = box.getBoundingClientRect;
    box.getBoundingClientRect = () => {
      const [x, y] = movedBy(box);
      const isSizedAgain =
        Number.parseFloat(box.style.getPropertyValue('--board-field-most')) < 600;

      return isSizedAgain ? sized() : rect(500 + x, -100 + y, 900 + x, 600 + y);
    };
    box.style.setProperty('--board-field-most', '600px');

    float.recentre();

    expect(movedBy(box)).toEqual([0, 0]);
  });

  it('is left on the bar by a drag that was still under way when it was put back', () => {
    const { box, slot, float } = scene();
    float.holdPlace();
    expect(slot.style.height).toBe('100px');
    float.lift(float.measure());
    float.grab({ x: 0, y: 0 }).move({ x: -50, y: -50 });

    float.dock(float.measure());
    vi.advanceTimersToNextFrame();

    expect(box.style.cssText).toBe('');
    expect(slot.style.height).toBe('');
  });
});
