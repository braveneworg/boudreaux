/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  BoardLiftScene,
  installBoardLiftWindow,
  liftField,
  liftedBox,
} from '@/test-utils/board-lift-scene';

installBoardLiftWindow();

describe('moving the lifted composer', () => {
  const rect = (left: number, top: number, right: number, bottom: number): DOMRect =>
    ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;
  const handle = (): HTMLElement => screen.getByRole('button', { name: 'Move the message box' });

  const lift = async (): Promise<void> => {
    render(<BoardLiftScene />);
    const box = liftedBox();
    const frame = box?.closest('[data-board-frame]');
    if (!box || !frame) {
      throw new Error('The composer is not on the board');
    }
    vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 1000, 800));
    vi.spyOn(box, 'getBoundingClientRect').mockImplementation(() => {
      const [x = 0, y = 0] = [...box.style.transform.matchAll(/(-?[\d.]+)px/g)].map(([, by]) =>
        Number(by)
      );
      return rect(200 + x, 300 + y, 900 + x, 600 + y);
    });
    await userEvent.click(liftField());
    handle().focus();
  };

  it.each([
    ['{ArrowUp}', 'translate3d(0px, -16px, 0)'],
    ['{Shift>}{ArrowLeft}{/Shift}', 'translate3d(-64px, 0px, 0)'],
    ['{Shift>}{ArrowRight}{ArrowRight}{/Shift}', 'translate3d(100px, 0px, 0)'],
  ])('goes with the keyboard, and no further than the board: %s', async (keys, transform) => {
    await lift();

    await userEvent.keyboard(keys);

    expect(liftedBox()?.style.transform).toBe(transform);
  });

  it('goes back over the last message with Home', async () => {
    await lift();
    await userEvent.keyboard('{ArrowUp}{Home}');

    expect(liftedBox()?.style.transform).toBe('');
  });

  it('follows the pointer that holds it, written once a frame, until it lets go', async () => {
    await lift();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    handle().setPointerCapture = vi.fn();

    fireEvent.pointerDown(handle(), { button: 0, clientX: 500, clientY: 310 });
    fireEvent.pointerMove(handle(), { clientX: 480, clientY: 300 });
    fireEvent.pointerMove(handle(), { clientX: 450, clientY: 290 });
    expect(liftedBox()?.style.transform).toBe('');
    vi.runAllTimers();
    expect(liftedBox()?.style.transform).toBe('translate3d(-50px, -20px, 0)');

    fireEvent.pointerUp(handle());
    fireEvent.pointerMove(handle(), { clientX: 0, clientY: 0 });
    vi.runAllTimers();
    vi.useRealTimers();
    expect(liftedBox()?.style.transform).toBe('translate3d(-50px, -20px, 0)');
  });

  it('stays on its bar when it is put back with the pointer still moving it', async () => {
    await lift();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    handle().setPointerCapture = vi.fn();
    fireEvent.pointerDown(handle(), { button: 0, clientX: 500, clientY: 310 });
    fireEvent.pointerMove(handle(), { clientX: 450, clientY: 290 });

    fireEvent.keyDown(liftField(), { key: 'Escape' });
    vi.runAllTimers();
    vi.useRealTimers();

    expect(liftedBox()?.dataset.boardComposer).toBe('docked');
    expect(liftedBox()?.style.transform).toBe('');
  });
});
