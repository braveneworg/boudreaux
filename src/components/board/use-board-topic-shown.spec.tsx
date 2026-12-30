/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, renderHook } from '@testing-library/react';

import { useBoardTopicShown } from './use-board-topic-shown';

/**
 * What the hook does with a topic in its list is proved through the pane
 * that uses it (`board-topic-pane-shown.spec.tsx`,
 * `board-topic-pane-asked.spec.tsx`). Here is what the pane's specs do not
 * reach: the reader going to the list of topics and back.
 */

/** A list that has more than fits in it, with a topic at its head that has scrolled out of sight. */
const scene = () => {
  const list = document.createElement('div');
  list.dataset.boardScroller = '';
  Object.defineProperties(list, {
    scrollHeight: { get: () => 2000 },
    clientHeight: { get: () => 600 },
  });
  const head = document.createElement('div');
  head.getBoundingClientRect = () => new DOMRect(0, -150, 600, 150);
  list.append(head);
  document.body.append(list);

  return { list, head };
};

/** The hook for one topic, whose reader is at the topic or at the list of topics. */
const renderShown = () =>
  renderHook(({ isAtList }) => useBoardTopicShown('t1', isAtList), {
    initialProps: { isAtList: false },
  });

afterEach(() => {
  document.body.replaceChildren();
});

describe('useBoardTopicShown', () => {
  it('has a topic that is not yet measured in sight: nothing is drawn over it or offered', () => {
    const { result } = renderShown();

    expect(result.current).toMatchObject({ isDrawnOver: false, isOffered: false, wasAsked: false });
  });

  it('draws a topic that is out of sight in its list over the messages', () => {
    const { head } = scene();
    const { result } = renderShown();

    act(() => {
      result.current.watchHead(head);
    });

    expect(result.current).toMatchObject({ isDrawnOver: true, isOffered: false });
  });

  it('leaves a topic its reader scrolled away hidden while they go to the list of topics', () => {
    const { list, head } = scene();
    const { result, rerender } = renderShown();
    act(() => {
      result.current.watchHead(head);
    });

    act(() => {
      fireEvent.wheel(list, { deltaY: 40 });
    });
    rerender({ isAtList: true });

    expect(result.current).toMatchObject({ isDrawnOver: false, isOffered: true });
  });

  it('shows the same topic again when its reader comes back to it from the list of topics', () => {
    const { list, head } = scene();
    const { result, rerender } = renderShown();
    act(() => {
      result.current.watchHead(head);
    });
    act(() => {
      fireEvent.wheel(list, { deltaY: 40 });
    });

    rerender({ isAtList: true });
    rerender({ isAtList: false });

    expect(result.current).toMatchObject({ isDrawnOver: true, isOffered: false });
  });

  it('breaks nothing for a topic that is in no list', () => {
    const { result } = renderShown();
    const head = document.createElement('div');

    expect(() => result.current.watchHead(head)()).not.toThrow();
  });
});
