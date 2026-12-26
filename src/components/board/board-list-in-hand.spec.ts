// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent } from '@testing-library/react';

import { isListInHand, watchListInHand } from './board-list-in-hand';

/** A list in the box its scrollbar is in, too. */
const scene = () => {
  const around = document.createElement('div');
  const list = document.createElement('div');
  const scrollbar = document.createElement('div');
  around.append(list, scrollbar);
  document.body.append(around);

  return { list, scrollbar, stop: watchListInHand(list) };
};

describe('a list in hand', () => {
  it('is held from a press on it, or on its scrollbar, to its release anywhere', () => {
    const { list, scrollbar } = scene();

    fireEvent.pointerDown(scrollbar, { button: 0, pointerType: 'mouse' });
    expect(isListInHand(list)).toBe(true);

    fireEvent.pointerUp(document, { pointerType: 'mouse' });
    expect(isListInHand(list)).toBe(false);
  });

  it('is held by a finger until it is lifted, though the browser ends its pointer to scroll', () => {
    const { list } = scene();

    fireEvent.pointerDown(list, { button: 0, pointerType: 'touch' });
    fireEvent.touchStart(list);
    fireEvent.pointerCancel(document, { pointerType: 'touch' });
    expect(isListInHand(list)).toBe(true);

    fireEvent.touchEnd(document);
    expect(isListInHand(list)).toBe(false);
  });

  it('is not held by another mouse button', () => {
    const { list } = scene();

    fireEvent.pointerDown(list, { button: 2, pointerType: 'mouse' });

    expect(isListInHand(list)).toBe(false);
  });

  it('is let go of when nothing follows it any more', () => {
    const { list, stop } = scene();
    fireEvent.touchStart(list);

    stop();

    expect(isListInHand(list)).toBe(false);
  });
});
