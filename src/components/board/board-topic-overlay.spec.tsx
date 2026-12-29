/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createRef } from 'react';
import type { ReactNode, Ref, RefObject } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardTopicOverlay } from './board-topic-overlay';

import type { BoardTopicOverlayHandle } from './board-topic-overlay';

interface Shown {
  takesFocus?: boolean;
  ref?: Ref<BoardTopicOverlayHandle>;
}

/** The shown topic, holding a link a reader may be on. */
const overlay = (onHidden: (hadFocus: boolean) => void, { takesFocus = true, ref }: Shown = {}) => (
  <BoardTopicOverlay ref={ref} takesFocus={takesFocus} onHidden={onHidden}>
    <a href="/community">A link in the topic</a>
  </BoardTopicOverlay>
);

/** Let a fade that ends at once, as it does with nothing to animate, tell its caller. */
const settle = (): Promise<void> => Promise.resolve();

const shown = (): HTMLElement => screen.getByRole('dialog', { name: 'Topic' });

/** Give the part of the shown topic that scrolls more in it than it is tall. */
const makeTall = (): void => {
  const inside = shown().firstElementChild;
  Object.defineProperties(inside, {
    scrollHeight: { get: () => 900 },
    clientHeight: { get: () => 400 },
  });
};

/** A finger put down on the shown topic and moved this far down it. */
const drag = (by: number): void => {
  fireEvent.touchStart(shown(), { touches: [{ clientY: 200 }] });
  fireEvent.touchMove(shown(), { touches: [{ clientY: 200 + by }] });
};

/** The shown topic's handle. An absence is never read through it: a spec with none fails here. */
const handleOf = (ref: RefObject<BoardTopicOverlayHandle | null>): BoardTopicOverlayHandle => {
  if (ref.current === null) {
    throw new Error('The topic is not shown.');
  }

  return ref.current;
};

describe('BoardTopicOverlay', () => {
  it('asks to be taken away once, however often Hide topic is pressed', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));
    const hide = screen.getByRole('button', { name: 'Hide topic' });

    fireEvent.click(hide);
    fireEvent.click(hide);

    await waitFor(() => expect(onHidden).toHaveBeenCalledTimes(1));
    await settle();
    expect(onHidden).toHaveBeenCalledTimes(1);
  });

  it('stays at a key that is not Escape', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));

    await userEvent.keyboard('a{Enter}');
    await settle();

    expect(onHidden).not.toHaveBeenCalled();
  });

  it('asks to be taken away at Escape pressed on something in it', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));
    screen.getByRole('link', { name: 'A link in the topic' }).focus();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(onHidden).toHaveBeenCalledTimes(1));
  });

  it('stays at Escape pressed outside it, which is for what the reader is in', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await settle();

    expect(onHidden).not.toHaveBeenCalled();
  });

  it('tells the caller’s latest function, not the one it was shown with', async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(overlay(first));
    rerender(overlay(latest));

    await userEvent.click(screen.getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });

  it('leaves the focus where the reader put it when its caller renders again', () => {
    const { rerender } = render(overlay(vi.fn()));
    const link = screen.getByRole('link', { name: 'A link in the topic' });
    link.focus();

    rerender(overlay(vi.fn()));

    expect(link).toHaveFocus();
  });

  it('takes the focus as it shows for a reader who asked for it', () => {
    render(overlay(vi.fn(), { takesFocus: true }));

    expect(shown()).toHaveFocus();
  });

  it('leaves the focus where it is when it shows by itself', () => {
    const page = (topic: ReactNode) => (
      <>
        <input aria-label="A reply being written" />
        {topic}
      </>
    );
    const { rerender } = render(page(null));
    const field = screen.getByRole('textbox', { name: 'A reply being written' });
    field.focus();

    rerender(page(overlay(vi.fn(), { takesFocus: false })));

    expect(shown()).toBeInTheDocument();
    expect(field).toHaveFocus();
  });

  it('says the focus was in it when it is hidden from inside', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));

    await userEvent.click(screen.getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(onHidden.mock.calls).toEqual([[true]]));
  });

  it('fades out when its caller hides it, and says the focus was elsewhere', async () => {
    const onHidden = vi.fn();
    const ref = createRef<BoardTopicOverlayHandle>();
    render(overlay(onHidden, { takesFocus: false, ref }));

    handleOf(ref).hide();

    await waitFor(() => expect(onHidden.mock.calls).toEqual([[false]]));
  });

  it.each([
    ['is in it, for a reader who asked for it', true],
    ['is elsewhere, for a topic that showed by itself', false],
  ])('tells its caller the focus %s', (_where, takesFocus) => {
    const ref = createRef<BoardTopicOverlayHandle>();
    render(overlay(vi.fn(), { takesFocus, ref }));

    expect(handleOf(ref).hasFocus()).toBe(takesFocus);
  });

  it('says nothing once it has been taken away while it fades', async () => {
    const onHidden = vi.fn();
    const ref = createRef<BoardTopicOverlayHandle>();
    const { unmount } = render(overlay(onHidden, { ref }));

    handleOf(ref).hide();
    unmount();
    await new Promise((resolve) => setTimeout(resolve));

    expect(onHidden).not.toHaveBeenCalled();
  });

  it('goes at the wheel when all of it fits, as the messages under it cannot be scrolled through it', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));

    fireEvent.wheel(shown(), { deltaY: 40 });

    await waitFor(() => expect(onHidden).toHaveBeenCalledTimes(1));
  });

  it('stays at the wheel when there is more of it to scroll to', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));
    makeTall();

    fireEvent.wheel(shown(), { deltaY: 40 });
    await settle();

    expect(onHidden).not.toHaveBeenCalled();
  });

  it.each([
    ['down', 24],
    ['up', -24],
  ])('goes when a finger drags %s it and all of it fits', async (_way, by) => {
    const onHidden = vi.fn();
    render(overlay(onHidden));

    drag(by);

    await waitFor(() => expect(onHidden).toHaveBeenCalledTimes(1));
  });

  it('stays under a finger that drags it when there is more of it to scroll to', async () => {
    const onHidden = vi.fn();
    render(overlay(onHidden));
    makeTall();

    drag(24);
    await settle();

    expect(onHidden).not.toHaveBeenCalled();
  });
});
