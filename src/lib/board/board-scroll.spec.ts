/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardArrivals,
  boardScrollChange,
  boardScrollTarget,
  isBoardScrollPinned,
} from './board-scroll';

const box = { scrollTop: 400, scrollHeight: 1000, clientHeight: 500 };
const shown = { topicId: 't1', ids: ['m5', 'm6'], jumpToken: 0 };

describe('boardScrollChange', () => {
  it('reads the first messages of a topic as the topic opening', () => {
    expect(boardScrollChange(null, shown)).toBe('opened');
  });

  it('reads the first message of a topic that had none as one that arrived', () => {
    expect(boardScrollChange({ ...shown, ids: [] }, { ...shown, ids: ['m1'] })).toBe('arrived');
  });

  it('reads another topic as that topic opening', () => {
    expect(boardScrollChange(shown, { ...shown, topicId: 't2' })).toBe('opened');
  });

  it('reads a new first message as older messages loaded above', () => {
    expect(boardScrollChange(shown, { ...shown, ids: ['m1', 'm5', 'm6'] })).toBe('older');
  });

  it('reads the reader’s own post as a jump to it', () => {
    expect(boardScrollChange(shown, { ...shown, jumpToken: 1 })).toBe('jump');
  });

  it('reads someone else’s new message as one that arrived', () => {
    expect(boardScrollChange(shown, { ...shown, ids: ['m5', 'm6', 'm7'] })).toBe('arrived');
  });

  it('reads a message approved between two others as one that arrived', () => {
    expect(boardScrollChange(shown, { ...shown, ids: ['m5', 'h1', 'm6'] })).toBe('arrived');
  });

  // Thirty messages are read at a time: one more, and the oldest is read no longer.
  it.each([
    ['someone else’s message', 0, 'arrived'],
    ['the reader’s own post', 1, 'jump'],
  ])('reads %s as itself when the oldest message goes as it comes', (_what, jumpToken, change) => {
    expect(boardScrollChange(shown, { ...shown, ids: ['m6', 'm7'], jumpToken })).toBe(change);
  });

  it('reads a new message that comes with older ones as one that arrived', () => {
    expect(boardScrollChange(shown, { ...shown, ids: ['m1', 'm5', 'm6', 'm7'] })).toBe('arrived');
  });

  it('reads the same messages, or one fewer, as nothing new', () => {
    expect(boardScrollChange(shown, { ...shown })).toBe('same');
    expect(boardScrollChange(shown, { ...shown, ids: ['m5'] })).toBe('same');
  });
});

describe('boardArrivals', () => {
  it('names what appeared after the first message already shown, in order', () => {
    expect(boardArrivals(['m5', 'm6'], ['m5', 'h1', 'm6', 'm7'])).toEqual(['h1', 'm7']);
  });

  it('leaves out the older messages that loaded above', () => {
    expect(boardArrivals(['m5'], ['m3', 'm4', 'm5', 'm6'])).toEqual(['m6']);
  });

  it('takes the first message of an empty list as one that appeared', () => {
    expect(boardArrivals([], ['m1'])).toEqual(['m1']);
  });
});

describe('isBoardScrollPinned', () => {
  it('is pinned at the very bottom', () => {
    expect(isBoardScrollPinned({ ...box, scrollTop: 500 })).toBe(true);
  });

  it('is pinned within a line or two of the bottom', () => {
    expect(isBoardScrollPinned({ ...box, scrollTop: 420 })).toBe(true);
  });

  it('is not pinned once the reader has scrolled up to read', () => {
    expect(isBoardScrollPinned({ ...box, scrollTop: 419 })).toBe(false);
  });

  it('is pinned when everything fits without scrolling', () => {
    expect(isBoardScrollPinned({ scrollTop: 0, scrollHeight: 300, clientHeight: 500 })).toBe(true);
  });
});

describe('boardScrollTarget', () => {
  it('opens a topic at its newest message, the bottom', () => {
    expect(
      boardScrollTarget({ change: 'opened', pinned: false, busy: false, isEmpty: false, ...box })
    ).toBe(500);
  });

  it('goes to the bottom after the reader’s own post, wherever they were', () => {
    expect(
      boardScrollTarget({ change: 'jump', pinned: false, busy: false, isEmpty: false, ...box })
    ).toBe(500);
  });

  it('goes nowhere when older messages load above', () => {
    expect(
      boardScrollTarget({ change: 'older', pinned: true, busy: false, isEmpty: false, ...box })
    ).toBeNull();
  });

  it.each([
    ['was at the bottom', true, false],
    ['had scrolled up to read', false, false],
    ['was at the bottom, doing something there', true, true],
  ])('goes to a new message for a reader who %s', (_who, pinned, busy) => {
    expect(boardScrollTarget({ change: 'arrived', pinned, busy, isEmpty: false, ...box })).toBe(
      500
    );
  });

  it('leaves a reader who is doing something in an earlier message where they are', () => {
    expect(
      boardScrollTarget({ change: 'arrived', pinned: false, busy: true, isEmpty: false, ...box })
    ).toBeNull();
  });

  it('moves nobody but a reader at the bottom when nothing arrived', () => {
    const same = { change: 'same', busy: false, isEmpty: false, ...box } as const;

    expect(boardScrollTarget({ ...same, pinned: false })).toBeNull();
    expect(boardScrollTarget({ ...same, pinned: true })).toBe(500);
  });

  it('opens a topic with no messages at its top, where what it is for is', () => {
    expect(
      boardScrollTarget({ change: 'opened', pinned: false, busy: false, isEmpty: true, ...box })
    ).toBe(0);
  });

  it('never answers a place above the top', () => {
    expect(
      boardScrollTarget({
        change: 'opened',
        pinned: true,
        busy: false,
        isEmpty: false,
        scrollHeight: 300,
        clientHeight: 500,
      })
    ).toBe(0);
  });
});
