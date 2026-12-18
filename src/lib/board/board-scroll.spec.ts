/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardScrollChange, boardScrollTarget, isBoardScrollPinned } from './board-scroll';

const box = { scrollTop: 400, scrollHeight: 1000, clientHeight: 500 };
const shown = { topicId: 't1', firstId: 'm5', jumpToken: 0 };

describe('boardScrollChange', () => {
  it('reads the first messages of a topic as the topic opening', () => {
    expect(boardScrollChange(null, shown)).toBe('opened');
  });

  it('reads another topic as that topic opening', () => {
    expect(boardScrollChange(shown, { ...shown, topicId: 't2' })).toBe('opened');
  });

  it('reads a new first message as older messages loaded above', () => {
    expect(boardScrollChange(shown, { ...shown, firstId: 'm1' })).toBe('older');
  });

  it('reads the reader’s own post as a jump to it', () => {
    expect(boardScrollChange(shown, { ...shown, jumpToken: 1 })).toBe('jump');
  });

  it('reads anything else as newer messages arriving below', () => {
    expect(boardScrollChange(shown, { ...shown })).toBe('newer');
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
    expect(boardScrollTarget({ change: 'opened', pinned: false, shift: 0, ...box })).toBe(500);
  });

  it('goes to the bottom after the reader’s own post, wherever they were', () => {
    expect(boardScrollTarget({ change: 'jump', pinned: false, shift: 0, ...box })).toBe(500);
  });

  it('keeps the same message in view when older ones load above it', () => {
    expect(boardScrollTarget({ change: 'older', pinned: false, shift: 320, ...box })).toBe(720);
  });

  it('follows a new message when the reader was at the bottom', () => {
    expect(boardScrollTarget({ change: 'newer', pinned: true, shift: 0, ...box })).toBe(500);
  });

  it('leaves the reader where they are reading when a new message arrives', () => {
    expect(boardScrollTarget({ change: 'newer', pinned: false, shift: 0, ...box })).toBeNull();
  });

  it('never answers a place above the top', () => {
    expect(
      boardScrollTarget({
        change: 'opened',
        pinned: true,
        shift: 0,
        scrollTop: 0,
        scrollHeight: 300,
        clientHeight: 500,
      })
    ).toBe(0);
  });
});
