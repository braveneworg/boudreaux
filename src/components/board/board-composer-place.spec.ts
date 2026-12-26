/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardComposerPlace, boardFieldHeights, boardOffsetInFrame } from './board-composer-place';

/** A desktop window: the frame, and in it the part of the messages' panel that scrolls. */
const FRAME = { left: 80, top: 128, right: 1360, bottom: 900 };
const LIST = { left: 492, top: 238, right: 1332, bottom: 726 };
/** A row of votes, this far down the window. */
const votesAt = (top: number) => ({ top, bottom: top + 30 });
/** A short message at the end of a list that fills its panel, its votes at its foot. */
const LAST = { top: 602, bottom: 710, votes: votesAt(680) };
/** The room under the composer: its shadow, and clear space over the message. */
const GAP = 24;

/** The composer's lower edge in the window, and its sides. */
const placed = (over: Partial<Parameters<typeof boardComposerPlace>[0]> = {}) => {
  const around = { frame: FRAME, list: LIST, covered: 60, last: LAST, ...over };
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

    expect(lower).toBe(LAST.top - GAP);
    expect(left).toBeGreaterThan(LIST.left);
    expect(right).toBeLessThan(LIST.right);
  });

  it('is above the last message of a topic that does not fill its panel', () => {
    expect(placed({ last: { top: 457, bottom: 540, votes: votesAt(510) } }).lower).toBe(457 - GAP);
  });

  it('leaves the names down the left in view where the panel is wide', () => {
    const { left, right } = placed({ list: { ...LIST, right: 1700 } });

    expect(right - left).toBe(820);
    expect(left - LIST.left).toBeGreaterThan(300);
  });

  it('keeps the end of a message too long to stay whole in view, with its votes', () => {
    const { lower } = placed({ last: { top: -200, bottom: 710, votes: votesAt(680) } });

    expect(lower).toBeCloseTo(710 - 488 * 0.4 - GAP);
  });

  it('keeps the votes in view of a message with a long thread open under them', () => {
    expect(placed({ last: { top: 380, bottom: 710, votes: votesAt(470) } }).lower).toBe(470 - GAP);
  });

  it('goes over the votes of a message whose open thread runs on under the panel', () => {
    expect(placed({ last: { top: 457, bottom: 960, votes: votesAt(510) } }).lower).toBe(510 - GAP);
  });

  it('goes under votes too high in the panel to go above, and grows no further than to them', () => {
    const { lower, room } = placed({ last: { top: 200, bottom: 710, votes: votesAt(300) } });

    expect(lower).toBe(LIST.bottom - GAP);
    expect(lower - room).toBe(330 + GAP);
  });

  it.each([
    ['out of the panel', 190],
    ['under the topic’s header', 290],
  ])('shows the end of a message whose votes are scrolled %s', (_where, votesTop) => {
    const { lower } = placed({ last: { top: 100, bottom: 710, votes: votesAt(votesTop) } });

    expect(lower).toBeCloseTo(710 - 488 * 0.4 - GAP);
  });

  it('reaches up over the panel’s search before it covers the last message', () => {
    // A laptop: 308px of messages.
    const { lower, room } = placed({
      list: { ...LIST, bottom: 546 },
      frame: { ...FRAME, bottom: 720 },
      last: { top: 440, bottom: 530, votes: votesAt(500) },
    });

    expect(lower).toBe(440 - GAP);
    expect(lower - room).toBeGreaterThan(FRAME.top);
    expect(room).toBeGreaterThan(210);
  });

  it.each([
    ['a common laptop', 657],
    ['the shortest window it lifts in', 608],
  ])('covers a message before it covers its votes, on %s', (_what, windowHeight) => {
    const bottom = windowHeight - 174;
    const last = { top: bottom - 124, bottom: bottom - 16, votes: votesAt(bottom - 46) };
    const { lower, room } = placed({
      list: { ...LIST, bottom },
      frame: { ...FRAME, bottom: windowHeight },
      last,
    });

    expect(lower).toBe(last.votes.top - GAP);
    expect(room).toBeGreaterThanOrEqual(210);
    expect(lower - room).toBeGreaterThan(FRAME.top);
  });

  it('stays in the panel when the votes of a tall message are still under it', () => {
    const bottom = 625 - 174;
    const { lower } = placed({
      list: { ...LIST, bottom },
      frame: { ...FRAME, bottom: 625 },
      last: { top: 250, bottom: 800, votes: votesAt(770) },
    });

    expect(lower).toBeLessThanOrEqual(bottom - GAP);
  });

  it('goes under a message, where there is room, before it covers its words', () => {
    const { lower } = placed({ last: { top: 300, bottom: 420, votes: votesAt(390) } });

    expect(lower).toBe(LIST.bottom - GAP);
  });

  it('is at the foot of a topic whose message is too high to go above, and grows no further than under it', () => {
    const { lower, room } = placed({ last: { top: 290, bottom: 380, votes: votesAt(350) } });

    expect(lower).toBe(LIST.bottom - GAP);
    expect(lower - room).toBe(380 + GAP);
  });

  it('is at the foot of a topic with no messages', () => {
    expect(placed({ last: null }).lower).toBe(LIST.bottom - GAP);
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
