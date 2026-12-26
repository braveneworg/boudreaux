/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { animate } from 'motion/mini';

import { SLIDE_EASE, prefersLessMotion } from './board-motion';

/**
 * Moves the parts of something from where they were to where they are after
 * a change to its layout. The change happens at once and only transforms
 * are animated, so the page is laid out once, however long the move takes.
 *
 * Each part says how it goes with `data-board-flip`:
 *
 * - `move`: it slides, at the size it now has. Words are never stretched.
 * - `stretch`: it slides and grows. For a sheet with nothing in it.
 *
 * Every part goes along one curve, so the edge of a sheet and the words on
 * it stay together all the way. No part is inside another.
 */

const PARTS = '[data-board-flip]';
const MOVE_SECONDS = 0.36;

type Running = ReturnType<typeof animate>;

/** The transform that puts a part back where it was. */
const backTo = (before: DOMRect, now: DOMRect, stretches: boolean): string => {
  const move = `translate(${before.left - now.left}px, ${before.top - now.top}px)`;

  return stretches
    ? `${move} scale(${before.width / now.width}, ${before.height / now.height})`
    : move;
};

export type BoardFlipBefore = ReadonlyMap<HTMLElement, DOMRect>;

/** Runs the moves of one element's parts, one move at a time. */
export class BoardFlip {
  private running: Array<{ part: HTMLElement; move: Running }> = [];

  /**
   * Where the parts are now, which is on their way if a move is running.
   * Taken before the change.
   */
  measure(root: HTMLElement): BoardFlipBefore {
    return new Map(
      [...root.querySelectorAll<HTMLElement>(PARTS)].map((part) => [
        part,
        part.getBoundingClientRect(),
      ])
    );
  }

  /** End the move that is running: every part is where it belongs. */
  stop(): void {
    this.running.forEach(({ part, move }) => {
      move.cancel();
      part.style.removeProperty('transform');
      part.style.removeProperty('transform-origin');
    });
    this.running = [];
  }

  /**
   * Move the parts from where they were to where the change has put them. A
   * part that was not there before is left to come in by itself.
   */
  play(root: HTMLElement, before: BoardFlipBefore): void {
    this.stop();
    if (prefersLessMotion()) {
      return;
    }

    // Everything is measured before anything is written, so it is laid out once.
    const moves = [...root.querySelectorAll<HTMLElement>(PARTS)].flatMap((part) => {
      const from = before.get(part);
      const now = part.getBoundingClientRect();
      if (from === undefined || now.width === 0 || now.height === 0) {
        return [];
      }

      return typeof part.animate === 'function'
        ? [{ part, from: backTo(from, now, part.dataset.boardFlip === 'stretch') }]
        : [];
    });
    this.running = moves.map(({ part, from }) => {
      part.style.transformOrigin = '0 0';
      const move = animate(
        part,
        { transform: [from, 'none'] },
        { duration: MOVE_SECONDS, ease: SLIDE_EASE }
      );

      return { part, move };
    });
    const mine = this.running;
    void Promise.all(mine.map(({ move }) => move)).then(() => {
      if (this.running === mine) {
        this.stop();
      }
    });
  }
}
