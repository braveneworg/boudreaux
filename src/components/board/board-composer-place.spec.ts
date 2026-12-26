/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardComposerPlace, boardFieldHeights, boardOffsetInFrame } from './board-composer-place';

/** A desktop window: the frame, and in it the part of the messages' panel that scrolls. */
const FRAME = { left: 80, top: 128, right: 1360, bottom: 900 };
const LIST = { left: 492, top: 238, right: 1332, bottom: 726 };

/** The composer's lower edge in the window, and its sides. */
const placed = (over: Partial<Parameters<typeof boardComposerPlace>[0]> = {}) => {
  const around = { frame: FRAME, list: LIST, contentHeight: 2000, lastHeight: 124, ...over };
  const { left, width, bottom, room } = boardComposerPlace(around);

  return {
    left: around.frame.left + left,
    right: around.frame.left + left + width,
    lower: around.frame.bottom - bottom,
    room,
  };
};

describe('boardComposerPlace', () => {
  it('is just above the last message, inside the panel', () => {
    const { left, right, lower } = placed();

    expect(lower).toBe(726 - 124 - 14);
    expect(left).toBeGreaterThan(LIST.left);
    expect(right).toBeLessThan(LIST.right);
  });

  it('leaves the names down the left in view where the panel is wide', () => {
    const { left, right } = placed({ list: { ...LIST, right: 1700 } });

    expect(right - left).toBe(820);
    expect(left - LIST.left).toBeGreaterThan(300);
  });

  it('keeps the end of a message too long to stay whole in view', () => {
    expect(placed({ lastHeight: 900 }).lower).toBeCloseTo(726 - 488 * 0.4 - 14);
  });

  it('reaches up over the panel’s search before it covers the last message', () => {
    // A laptop: 308px of messages.
    const list = { ...LIST, bottom: 546 };
    const { lower, room } = placed({ list, frame: { ...FRAME, bottom: 720 } });

    expect(lower).toBeCloseTo(546 - 0.4 * 308 - 14);
    expect(lower - room).toBeGreaterThan(FRAME.top);
    expect(room).toBeGreaterThan(210);
  });

  it('is at the foot of a topic too short to go above anything', () => {
    expect(placed({ contentHeight: 150, lastHeight: 100 }).lower).toBe(712);
    expect(placed({ contentHeight: 0, lastHeight: 0 }).lower).toBe(712);
  });
});

describe('boardFieldHeights', () => {
  it.each([
    ['a few paragraphs tall where there is room', 500, { least: 144, most: 360 }],
    ['as tall as there is room for in a short window', 250, { least: 110, most: 110 }],
    ['never too small to write in', 100, { least: 72, most: 72 }],
  ])('makes the field %s', (_what, room, heights) => {
    expect(boardFieldHeights(room, 140)).toEqual(heights);
  });
});

describe('boardOffsetInFrame', () => {
  const RESTS = { left: 500, top: 300, right: 1300, bottom: 600 };

  it('goes where it is dragged inside the frame', () => {
    expect(boardOffsetInFrame({ x: -100, y: 50 }, RESTS, FRAME)).toEqual({ x: -100, y: 50 });
  });

  it.each([
    ['the top left', { x: -9999, y: -9999 }, { x: -420, y: -158 }],
    ['the bottom right', { x: 9999, y: 9999 }, { x: 60, y: 300 }],
  ])('stops at %s of the frame', (_where, asked, stopped) => {
    expect(boardOffsetInFrame(asked, RESTS, FRAME)).toEqual(stopped);
  });
});
