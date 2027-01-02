/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// @vitest-environment happy-dom
import { isBoardTopicInSight, watchBoardTopicInSight } from './board-topic-sight';

/** A box from one edge down to another. */
const box = (top: number, bottom: number): DOMRect => new DOMRect(0, top, 600, bottom - top);

/** The list's own top edge on the page, in every case here. */
const LIST_TOP = 100;

describe('isBoardTopicInSight', () => {
  it.each([
    ['in sight when it starts where the list does', 100, true],
    ['in sight when it starts further down the list', 137, true],
    ['in sight when its top is a fraction of a pixel over the list’s', 99.6, true],
    ['out of sight when its top is over the list’s, though the rest is in it', 40, false],
    ['out of sight when a pixel of its top is over the list’s', 99, false],
    ['out of sight when it is far over the list', -900, false],
  ])('finds a topic %s', (_what, top, isInSight) => {
    expect(isBoardTopicInSight({ top }, LIST_TOP)).toBe(isInSight);
  });

  it('finds a topic in sight on a page that lays nothing out, where every box is at 0', () => {
    expect(isBoardTopicInSight(new DOMRect(), 0)).toBe(true);
  });
});

/** The observers made, each with the elements it watches and a way to report to it. */
const observers: Array<{ watched: Element[]; report: () => void; stopped: boolean }> = [];

class ResizeObserverStub {
  private readonly made: (typeof observers)[number];

  constructor(report: () => void) {
    this.made = { watched: [], report, stopped: false };
    observers.push(this.made);
  }

  observe(element: Element): void {
    this.made.watched.push(element);
  }

  unobserve(): void {}

  disconnect(): void {
    this.made.stopped = true;
  }
}

/** A list with a topic at its head, each where the spec says it is. */
const scene = (topic: DOMRect, bar?: { height: number }) => {
  const list = document.createElement('div');
  list.getBoundingClientRect = () => box(LIST_TOP, 700);
  Object.defineProperty(list, 'clientHeight', { configurable: true, value: 700 - LIST_TOP });
  if (bar !== undefined) {
    const stays = document.createElement('div');
    stays.dataset.boardHeads = '';
    stays.style.position = 'sticky';
    stays.getBoundingClientRect = () => box(LIST_TOP, LIST_TOP + bar.height);
    list.append(stays);
  }
  const head = document.createElement('div');
  const at = { topic };
  head.getBoundingClientRect = () => at.topic;
  list.append(head);
  document.body.append(list);

  return { list, head, at };
};

describe('watchBoardTopicInSight', () => {
  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('says whether the topic is in sight as it starts', () => {
    const { list, head } = scene(box(100, 250));
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[true]]);
  });

  it('says it again each time the list scrolls', () => {
    const { list, head, at } = scene(box(100, 250));
    const onSight = vi.fn();
    watchBoardTopicInSight(list, head, onSight);

    at.topic = box(40, 190);
    list.dispatchEvent(new Event('scroll'));
    at.topic = box(100, 250);
    list.dispatchEvent(new Event('scroll'));

    expect(onSight.mock.calls).toEqual([[true], [false], [true]]);
  });

  it('says it again when the list or the topic changes size', () => {
    const { list, head, at } = scene(box(100, 250));
    const onSight = vi.fn();
    watchBoardTopicInSight(list, head, onSight);

    at.topic = box(40, 250);
    observers[0]?.report();

    expect(observers[0]?.watched).toEqual([list, head]);
    expect(onSight.mock.calls).toEqual([[true], [false]]);
  });

  it('counts a topic whose top is behind a bar that stays over the list as out of sight', () => {
    // Its top is 20px into the list, under a bar 37px tall.
    const { list, head } = scene(box(120, 270), { height: 37 });
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[false]]);
  });

  it('finds a topic that starts under such a bar in sight', () => {
    const { list, head } = scene(box(137, 287), { height: 37 });
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[true]]);
  });

  it('counts a topic that is not drawn in a list that is as out of sight, whatever its box says', () => {
    const { list, head } = scene(box(100, 250));
    head.hidden = true;
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[false]]);
  });

  it('counts a topic that is not drawn as in sight in a list that is not drawn either, in a pane off the screen', () => {
    const { list, head } = scene(new DOMRect());
    list.getBoundingClientRect = () => new DOMRect();
    Object.defineProperty(list, 'clientHeight', { value: 0 });
    head.hidden = true;
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[true]]);
  });

  it('says a topic is in sight once it is drawn where the list starts', () => {
    const { list, head } = scene(box(100, 250));
    head.hidden = true;
    const onSight = vi.fn();
    watchBoardTopicInSight(list, head, onSight);

    head.hidden = false;
    observers[0]?.report();

    expect(onSight.mock.calls).toEqual([[false], [true]]);
  });

  it('measures from the list’s own top where the bar is not drawn', () => {
    // A bar that is not drawn has no height.
    const { list, head } = scene(box(100, 250), { height: 0 });
    const onSight = vi.fn();

    watchBoardTopicInSight(list, head, onSight);

    expect(onSight.mock.calls).toEqual([[true]]);
  });

  it('says no more once it is stopped', () => {
    const { list, head, at } = scene(box(100, 250));
    const onSight = vi.fn();
    const stop = watchBoardTopicInSight(list, head, onSight);

    stop();
    at.topic = box(-200, -50);
    list.dispatchEvent(new Event('scroll'));

    expect(onSight.mock.calls).toEqual([[true]]);
    expect(observers[0]?.stopped).toBe(true);
  });
});
