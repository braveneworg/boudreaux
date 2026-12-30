/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// @vitest-environment happy-dom
import { fireEvent } from '@testing-library/react';

import { hearWheelOrDrag, watchReaderScroll } from './board-reader-scroll';

/** A list in the box that holds it and its scrollbar, with a message, a link, a button and a reply field in it. */
const scene = () => {
  const around = document.createElement('div');
  around.innerHTML = `
    <div data-list>
      <p>A message</p>
      <a href="/community">A link in a message</a>
      <button type="button">Vote</button>
      <div contenteditable="true">A reply being written</div>
      <textarea></textarea>
    </div>
    <div data-board-thumb></div>`;
  document.body.append(around);
  const find = (selector: string): HTMLElement => {
    const found = around.querySelector<HTMLElement>(selector);
    if (found === null) {
      throw new Error(`Nothing matches ${selector}`);
    }

    return found;
  };

  return { around, find, list: find('[data-list]') };
};

/** A finger put down on an element and moved this far down it. */
const drag = (element: HTMLElement, by: number, fingers = 1): void => {
  const touches = (clientY: number) => Array.from({ length: fingers }, () => ({ clientY }));
  fireEvent.touchStart(element, { touches: touches(200) });
  fireEvent.touchMove(element, { touches: touches(200 + by) });
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('watchReaderScroll', () => {
  it.each([
    ['down', 40],
    ['up', -40],
  ])('hears the wheel turned %s over the list', (_way, deltaY) => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.wheel(find('p'), { deltaY });

    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  it('does not take a wheel turned with Control down, which zooms the page, for a scroll', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);
    // The test page's wheel event does not take the key from what it is made with.
    const zoom = new WheelEvent('wheel', { deltaY: 40, bubbles: true });
    Object.defineProperty(zoom, 'ctrlKey', { value: true });

    list.dispatchEvent(zoom);

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('does not take a wheel turned sideways for a scroll', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.wheel(list, { deltaX: 40, deltaY: 0 });

    expect(onScroll).not.toHaveBeenCalled();
  });

  it.each([
    ['down', 24],
    ['up', -24],
  ])('hears a finger dragged %s the list', (_way, by) => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    drag(list, by);

    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  it('does not take a finger that barely moves, which is a press, for a scroll', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    drag(list, 10);

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('does not take two fingers, which pinch the page, for a scroll', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    drag(list, 24, 2);

    expect(onScroll).not.toHaveBeenCalled();
  });

  it.each(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab'])(
    'hears %s pressed on something in the list',
    (key) => {
      const { list, find } = scene();
      const onScroll = vi.fn();
      watchReaderScroll(list, onScroll);

      fireEvent.keyDown(find('a'), { key });

      expect(onScroll).toHaveBeenCalledTimes(1);
    }
  );

  it.each(['Enter', 'Escape', 'a'])('does not take the key "%s" for a scroll', (key) => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.keyDown(find('a'), { key });

    expect(onScroll).not.toHaveBeenCalled();
  });

  it.each(['[contenteditable]', 'textarea'])(
    'does not take a key that moves the caret in %s for a scroll',
    (field) => {
      const { list, find } = scene();
      const onScroll = vi.fn();
      watchReaderScroll(list, onScroll);

      fireEvent.keyDown(find(field), { key: 'ArrowUp' });
      fireEvent.keyDown(find(field), { key: 'Home' });

      expect(onScroll).not.toHaveBeenCalled();
    }
  );

  it('does not take the space bar on a button, which it presses, for a scroll', () => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.keyDown(find('button'), { key: ' ' });

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('hears a key pressed on the list itself, which a press on its words gave the focus', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.keyDown(list, { key: 'PageUp' });

    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  it('hears the scrollbar taken hold of, beside the list', () => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.pointerDown(find('[data-board-thumb]'));

    expect(onScroll).toHaveBeenCalledTimes(1);
  });

  it('does not take a press on a message for a scroll', () => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    fireEvent.pointerDown(find('p'));

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('does not take a scroll the page made itself for the reader’s', () => {
    const { list } = scene();
    const onScroll = vi.fn();
    watchReaderScroll(list, onScroll);

    list.scrollTop = 300;
    fireEvent.scroll(list);

    expect(onScroll).not.toHaveBeenCalled();
  });

  it('hears nothing more once it is stopped', () => {
    const { list, find } = scene();
    const onScroll = vi.fn();
    const stop = watchReaderScroll(list, onScroll);

    stop();
    fireEvent.wheel(list, { deltaY: 40 });
    drag(list, 24);
    fireEvent.keyDown(find('a'), { key: 'PageDown' });
    fireEvent.pointerDown(find('[data-board-thumb]'));

    expect(onScroll).not.toHaveBeenCalled();
  });
});

describe('hearWheelOrDrag', () => {
  it('hears the wheel and a dragged finger, and no key', () => {
    const { list, find } = scene();
    const onMove = vi.fn();
    hearWheelOrDrag(list, onMove, new AbortController().signal);

    fireEvent.wheel(list, { deltaY: 40 });
    drag(list, 24);
    fireEvent.keyDown(find('a'), { key: 'PageDown' });

    expect(onMove).toHaveBeenCalledTimes(2);
  });

  it('hears nothing more once its signal has ended', () => {
    const { list } = scene();
    const onMove = vi.fn();
    const hearing = new AbortController();
    hearWheelOrDrag(list, onMove, hearing.signal);

    hearing.abort();
    fireEvent.wheel(list, { deltaY: 40 });
    drag(list, 24);

    expect(onMove).not.toHaveBeenCalled();
  });
});
