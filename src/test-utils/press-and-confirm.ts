/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/** The question on screen: the one a control that asks before it acts has opened. */
export const boardQuestion = (): HTMLElement => screen.getByRole('alertdialog');

/**
 * Press a control that asks before it acts, then say yes to its question.
 *
 * @param control - The control's accessible name.
 * @param confirmLabel - The words on the question's button that goes ahead.
 */
export const pressAndConfirm = async (control: string, confirmLabel: string): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: control }));
  await userEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: confirmLabel })
  );
};

/**
 * Keep a closing dialog in the page, as its exit animation does in a
 * browser. The DOM the unit specs run on has no animations, so a dialog
 * leaves the moment it closes and nothing can be pressed on its way out.
 * Radix waits for an exit animation when a closing element's animation name
 * differs from the one it had open; this reports such a pair.
 *
 * The caller restores `window.getComputedStyle` (`vi.restoreAllMocks()`).
 */
export const holdClosingDialogs = (): void => {
  const computedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
    const styles = computedStyle(element, pseudoElement);

    return new Proxy(styles, {
      get: (target, property): unknown => {
        if (property === 'animationName') {
          return `dialog-${element.getAttribute('data-state') ?? 'open'}`;
        }

        // A method must run on the real declaration, not on this stand-in.
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
};

/**
 * An action a question waits on, still running until it is settled.
 *
 * @returns The action's promise, and the call that ends it.
 */
export const pendingAction = (): { running: Promise<void>; settle: () => void } => {
  const { promise: running, resolve: settle } = Promise.withResolvers<void>();

  return { running, settle };
};
